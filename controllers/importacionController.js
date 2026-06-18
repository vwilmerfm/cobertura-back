const pool = require('../config/db');
const xlsx = require('xlsx');
const exceljs = require('exceljs');

const MAPA_ABREVIATURAS = {
    '01': 'CH', '02': 'LP', '03': 'CB', '04': 'OR',
    '05': 'PT', '06': 'TJ', '07': 'SC', '08': 'BE', '09': 'PA'
};

exports.descargarPlantillaPersonal = async (req, res) => {
    try {
        const workbook = new exceljs.Workbook();
        const worksheet = workbook.addWorksheet('Personal');

        worksheet.columns = [
            { header: 'Nombres', key: 'nombres', width: 25 },
            { header: 'Paterno', key: 'paterno', width: 20 },
            { header: 'Materno', key: 'materno', width: 20 },
            { header: 'Ci', key: 'carnet', width: 15 },
            { header: 'Expedición', key: 'expedicion', width: 15 },
            { header: 'Cargo Actual', key: 'cargo', width: 25 },
            { header: 'Departamento', key: 'depto', width: 20 },
            { header: 'Provincia', key: 'prov', width: 35 },
            { header: 'Municipio', key: 'mpio', width: 35 },
            { header: 'Área Censal', key: 'area', width: 15, style: { numFmt: '@' } },
        ];

        worksheet.getRow(1).eachCell((cell) => {
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2D5A31' } };
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=formato_personal.xlsx');

        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        console.error('Error al generar plantilla de personal:', error);
        res.status(500).json({ error: 'Error al generar la plantilla' });
    }
};

exports.importarPersonal = async (req, res) => {
    if (!req.file)
        return res.status(400).json({ error: 'Por favor, suba un archivo Excel.' });

    const usucre = req.user.username;
    let exitosos = 0;
    let errores = [];

    const client = await pool.connect();

    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

        if (data.length === 0)
            return res.status(400).json({ error: 'El archivo Excel está vacío.' });

        await client.query('BEGIN');

        const carnetsProcesados = new Set();

        for (let i = 0; i < data.length; i++) {
            const row = data[i];
            const filaExcel = i + 2;
            const ciExcel = String(row['Ci']).trim();

            if (carnetsProcesados.has(ciExcel)) {
                errores.push(`Fila ${filaExcel}: El CI ${ciExcel} está repetido en el archivo.`);
                continue;
            }

            carnetsProcesados.add(ciExcel);

            const resDuplicado = await client.query(`SELECT id_persona FROM seg_persona WHERE carnet = $1`, [ciExcel]);

            if (resDuplicado.rowCount > 0) {
                errores.push(`Fila ${filaExcel}: El CI ${ciExcel} ya existe en la base de datos.`);
                continue;
            }

            if (!row['Nombres'] || !row['Ci'] || !row['Departamento']) {
                errores.push(`Fila ${filaExcel}: Faltan datos obligatorios (Nombres, Ci o Departamento).`);
                continue;
            }

            const resDepto = await client.query(`SELECT id, cod_depto FROM cartografia.vw_ca_lim_depto WHERE UPPER(depto) = UPPER($1)`, [row['Departamento']]);
            if (resDepto.rowCount === 0) { errores.push(`Fila ${filaExcel}: Departamento '${row['Departamento']}' no encontrado.`); continue; }
            const depto = resDepto.rows[0];

            const resProv = await client.query(`SELECT id, cod_prov FROM cartografia.vw_ca_lim_prov WHERE UPPER(prov) = UPPER($1) AND cod_depto = $2`, [row['Provincia'], depto.cod_depto]);
            if (resProv.rowCount === 0) { errores.push(`Fila ${filaExcel}: Provincia '${row['Provincia']}' no encontrada en el departamento.`); continue; }
            const prov = resProv.rows[0];

            const resMpio = await client.query(`SELECT id, cod_mpio FROM cartografia.vw_ca_municipios_ds_5050 WHERE UPPER(mpio) = UPPER($1) AND cod_prov = $2`, [row['Municipio'], prov.cod_prov]);
            if (resMpio.rowCount === 0) { errores.push(`Fila ${filaExcel}: Municipio '${row['Municipio']}' no encontrado en la provincia.`); continue; }
            const mpio = resMpio.rows[0];

            const areaExcel = String(row['Área Censal']).trim();
            const resArea = await client.query(`SELECT gid as id FROM cartografia.vw_ca_mr_ad_areacensal WHERE areacensal_ca = $1 AND cod_mpio = $2`, [areaExcel, mpio.cod_mpio]);
            if (resArea.rowCount === 0) { errores.push(`Fila ${filaExcel}: Área Censal '${areaExcel}' no coincide en el municipio.`); continue; }
            const area = resArea.rows[0];

            const insertQuery = `
                INSERT INTO seg_persona (
                    id_departamento, id_provincia, id_municipio, id_area_censal,
                    nombre, paterno, materno, carnet, expedicion, cargo_actual,
                    estado, usucre, feccre, id_usuario, id_rol
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ACTIVO', $11, NOW(), -1, -1)
            `;

            await client.query(insertQuery, [
                depto.cod_depto,
                prov.cod_prov,
                mpio.cod_mpio,
                areaExcel,
                row['Nombres'],
                row['Paterno'] || '',
                row['Materno'] || '',
                ciExcel,
                row['Expedición'] || '',
                row['Cargo Actual'] || '',
                usucre
            ]);

            exitosos++;
        }

        if (errores.length > 0 && exitosos === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ mensaje: 'Falló la importación. Ningún registro era válido.', errores });
        }

        await client.query('COMMIT');
        res.status(200).json({
            mensaje: `Importación finalizada. Se registraron ${exitosos} personas correctamente.`,
            errores: errores.length > 0 ? errores : null
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error en importación:', error);
        res.status(500).json({ error: 'Error interno procesando el archivo Excel.' });
    } finally {
        client.release();
    }
};

exports.descargarPlantillaBrigadas = async (req, res) => {
    try {
        const workbook = new exceljs.Workbook();
        const worksheet = workbook.addWorksheet('Brigadas');

        worksheet.columns = [
            { header: 'Departamento', key: 'depto', width: 20 },
            { header: 'Provincia', key: 'prov', width: 35 },
            { header: 'Municipio', key: 'mpio', width: 35 },
            { header: 'Área Censal', key: 'area', width: 15, style: { numFmt: '@' } }
        ];

        worksheet.getRow(1).eachCell((cell) => {
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2D5A31' } };
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=formato_brigada.xlsx');

        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        console.error('Error al generar plantilla:', error);
        res.status(500).json({
            error: 'Error al generar la plantilla'
        });
    }
};

exports.importarBrigadas = async (req, res) => {
    if (!req.file)
        return res.status(400).json({
            error: 'No se subió ningún archivo'
        });

    const usucre = req.user.username;
    const client = await pool.connect();

    try {
        const workbook = new exceljs.Workbook();
        await workbook.xlsx.load(req.file.buffer);
        const worksheet = workbook.getWorksheet(1);

        const resultados = [];
        const contadoresDepto = {};

        await client.query('BEGIN');

        for (let i = 2; i <= worksheet.rowCount; i++) {
            const row = worksheet.getRow(i);
            const deptoText = row.getCell(1).text?.trim();
            const provText = row.getCell(2).text?.trim();
            const mpioText = row.getCell(3).text?.trim();
            const areaText = row.getCell(4).text?.trim();

            if (!deptoText && !provText && !mpioText && !areaText)
                continue;

            try {
                const resDepto = await client.query('SELECT id, cod_depto FROM cartografia.vw_ca_lim_depto WHERE depto = $1', [deptoText]);
                if (resDepto.rowCount === 0) throw new Error(`Departamento "${deptoText}" no encontrado`);
                const { id: id_departamento, cod_depto } = resDepto.rows[0];

                const resProv = await client.query('SELECT cod_prov FROM cartografia.vw_ca_lim_prov WHERE prov = $1 AND cod_depto = $2', [provText, cod_depto]);
                if (resProv.rowCount === 0) throw new Error(`Provincia "${provText}" no encontrada en ${deptoText}`);
                const cod_prov = resProv.rows[0].cod_prov.slice(-2);

                const resMpio = await client.query('SELECT cod_mpio FROM cartografia.vw_ca_municipios_ds_5050 WHERE mpio = $1 AND cod_depto = $2', [mpioText, cod_depto]);
                if (resMpio.rowCount === 0) throw new Error(`Municipio "${mpioText}" no encontrado`);
                const cod_mpio = resMpio.rows[0].cod_mpio.slice(-2);

                const resArea = await client.query('SELECT areacensal_ca FROM cartografia.vw_ca_mr_ad_areacensal WHERE areacensal_ca = $1 AND CAST(cod_mpio AS INTEGER) = $2', [areaText, parseInt(resMpio.rows[0].cod_mpio, 10)]);
                if (resArea.rowCount === 0) throw new Error(`Área "${areaText}" no encontrada`);
                const cod_area_censal = resArea.rows[0].areacensal_ca.slice(-2);

                if (!contadoresDepto[id_departamento]) {
                    const countResult = await client.query('SELECT COALESCE(MAX(id_brigada), 0) as max_id FROM ope_brigada WHERE id_departamento = $1', [id_departamento]);
                    contadoresDepto[id_departamento] = parseInt(countResult.rows[0].max_id, 10) + 1;
                } else {
                    contadoresDepto[id_departamento]++;
                }

                const correlativo = contadoresDepto[id_departamento];
                const deptoStr = String(cod_depto).padStart(2, '0');
                const abrevDepto = MAPA_ABREVIATURAS[deptoStr] || 'XX';
                const codigo_brigada = `B${abrevDepto}-${deptoStr}/${cod_mpio}/${cod_area_censal}-${correlativo}`;

                const insertQuery = `
                    INSERT INTO ope_brigada (id_departamento, id_proyecto, codigo_brigada, estado, usucre, feccre, cod_mpio, areacensal_ca, cod_prov) 
                    VALUES ($1, 17, $2, 'CREADO', $3, NOW(), $4, $5, $6) 
                    RETURNING id_brigada, codigo_brigada;
                `;
                const insertResult = await client.query(insertQuery, [id_departamento, codigo_brigada, usucre, cod_mpio, cod_area_censal, cod_prov]);

                resultados.push({
                    fila: i,
                    departamento: deptoText,
                    provincia: provText,
                    municipio: mpioText,
                    area: areaText,
                    codigo_brigada: insertResult.rows[0].codigo_brigada,
                    id_brigada: insertResult.rows[0].id_brigada,
                    estado: 'Éxito',
                    mensaje: 'Creada correctamente'
                });

            } catch (err) {
                resultados.push({
                    fila: i,
                    departamento: deptoText,
                    provincia: provText,
                    municipio: mpioText,
                    area: areaText,
                    codigo_brigada: 'N/A',
                    id_brigada: null,
                    estado: 'Error',
                    mensaje: err.message
                });
            }
        }

        await client.query('COMMIT');

        res.status(200).json({
            mensaje: 'Proceso de importación finalizado',
            resultados: resultados
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error masivo en importación:', error);
        res.status(500).json({ error: 'Error interno procesando el archivo' });
    } finally {
        client.release();
    }
};