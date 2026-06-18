const pool = require('../config/db');
const xlsx = require('xlsx');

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

            if (resDepto.rowCount === 0) {
                errores.push(`Fila ${filaExcel}: Departamento '${row['Departamento']}' no encontrado.`);
                continue;
            }

            const depto = resDepto.rows[0];
            const resProv = await client.query(`SELECT id, cod_prov FROM cartografia.vw_ca_lim_prov WHERE UPPER(prov) = UPPER($1) AND cod_depto = $2`, [row['Provincia'], depto.cod_depto]);

            if (resProv.rowCount === 0) {
                errores.push(`Fila ${filaExcel}: Provincia '${row['Provincia']}' no encontrada en el departamento.`);
                continue;
            }

            const prov = resProv.rows[0];
            const resMpio = await client.query(`SELECT id, cod_mpio FROM cartografia.vw_ca_municipios_ds_5050 WHERE UPPER(mpio) = UPPER($1) AND cod_prov = $2`, [row['Municipio'], prov.cod_prov]);

            if (resMpio.rowCount === 0) {
                errores.push(`Fila ${filaExcel}: Municipio '${row['Municipio']}' no encontrado en la provincia.`);
                continue;
            }

            const mpio = resMpio.rows[0];
            const areaExcel = String(row['Área Censal']).trim();
            const resArea = await client.query(`SELECT gid as id FROM cartografia.vw_ca_mr_ad_areacensal WHERE areacensal_ca = $1 AND cod_mpio = $2`, [areaExcel, mpio.cod_mpio]);

            if (resArea.rowCount === 0) {
                errores.push(`Fila ${filaExcel}: Área Censal '${areaExcel}' no coincide en el municipio.`); continue;
            }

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