const pool = require('../config/db');
const ExcelJS = require('exceljs');

const obtenerDataReporte = async (id_departamento, cod_mpio) => {
    let query = `
        WITH brigadas_extraidas AS (
            SELECT
                b.id_brigada,
                b.codigo_brigada,
                b.id_departamento,
                b.areacensal_ca, 
                SPLIT_PART(b.codigo_brigada, '-', 2) AS codigo_div
            FROM ope_brigada b
            WHERE b.id_proyecto = 17 AND b.estado IN ('CREADO', 'ASIGNADO')
        ),
             brigadas_codigos AS (
                 SELECT
                     *,
                     SPLIT_PART(codigo_div, '/', 1) AS p_depto,
                     SPLIT_PART(codigo_div, '/', 2) AS p_prov,
                     SPLIT_PART(codigo_div, '/', 3) AS p_mpio
                 FROM brigadas_extraidas
             )
        SELECT
            d.depto AS departamento,
            m.mpio AS municipio,
            bc.areacensal_ca,
            bc.codigo_brigada,
            per.nombre || ' ' || COALESCE(per.paterno, '') || ' ' || COALESCE(per.materno, '') AS nombre_completo,
            r.descripcion AS rol,
            per.carnet,
            u.feccre AS fecha_alta,
            u.fecmod AS fecha_baja,
            u.estado
        FROM seg_usuario u
                 INNER JOIN seg_persona per ON u.id_persona = per.id_persona
                 INNER JOIN brigadas_codigos bc ON u.id_brigada = bc.id_brigada
                 LEFT JOIN seg_rol r ON u.id_rol = r.id_rol
                 LEFT JOIN cartografia.vw_ca_lim_depto d ON d.id = bc.id_departamento
                 LEFT JOIN cartografia.vw_ca_lim_prov p_cat
                           ON p_cat.cod_depto = d.cod_depto AND p_cat.cod_prov IN (bc.p_depto || bc.p_prov, bc.p_prov)
                 LEFT JOIN cartografia.vw_ca_municipios_ds_5050 m
                           ON m.cod_depto = d.cod_depto AND m.cod_prov = p_cat.cod_prov AND m.cod_mpio IN (bc.p_depto || bc.p_prov || bc.p_mpio, bc.p_mpio)
        
        WHERE u.estado IN ('ACTIVO', 'ASIGNADO', 'INACTIVO', 'REMOVIDO')
    `;

    const params = [];
    let paramCount = 1;

    if (id_departamento) {
        query += ` AND d.id = $${paramCount}`;
        params.push(id_departamento);
        paramCount++;
    }
    if (cod_mpio) {
        query += ` AND m.cod_mpio = $${paramCount}`;
        params.push(cod_mpio);
        paramCount++;
    }

    query += ` ORDER BY d.depto, m.mpio, bc.codigo_brigada, r.id_rol DESC`;

    const result = await pool.query(query, params);

    return result.rows.map((row, index) => {
        // const formatDate = (date) => date ? new Date(date).toISOString().split('T')[0] : '';

        const formatDate = (date) => {
            if (!date) return '';
            const d = new Date(date);
            const dia = d.getDate();
            const mes = d.getMonth() + 1;
            const anio = d.getFullYear();

            return `${dia}/${mes}/${anio}`;
        };

        const isBaja = row.estado === 'INACTIVO' || row.estado === 'REMOVIDO';

        return {
            nro: index + 1,
            departamento: row.departamento,
            municipio: row.municipio,
            areacensal_ca: row.areacensal_ca,
            codigo_brigada: row.codigo_brigada,
            nombre: row.nombre_completo.replace(/\s+/g, ' ').trim(),
            rol: row.rol,
            carnet: row.carnet,
            fecha_inicio: formatDate(row.fecha_alta),
            fecha_final: isBaja ? formatDate(row.fecha_baja) : '',
            fecha_alta: formatDate(row.fecha_alta),
            fecha_baja: isBaja ? formatDate(row.fecha_baja) : '',
            estado: row.estado
        };
    });
};

exports.getReportePersonalTabla = async (req, res) => {
    try {
        const { id_departamento, cod_mpio } = req.query;
        const data = await obtenerDataReporte(id_departamento, cod_mpio);
        res.json(data);
    } catch (error) {
        console.error('Error generando reporte tabla:', error);
        res.status(500).json({ error: 'Error interno generando el reporte' });
    }
};

exports.descargarReporteExcel = async (req, res) => {
    try {
        const { id_departamento, cod_mpio } = req.query;
        const data = await obtenerDataReporte(id_departamento, cod_mpio);

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Personal Censal');

        worksheet.columns = [
            { header: 'N°', key: 'nro', width: 5 },
            { header: 'Departamento', key: 'departamento', width: 20 },
            { header: 'Municipio', key: 'municipio', width: 20 },
            { header: 'Area Censal', key: 'areacensal_ca', width: 15 },
            { header: 'Codigo de Brigada', key: 'codigo_brigada', width: 20 },
            { header: 'Nombre', key: 'nombre', width: 35 },
            { header: 'Rol', key: 'rol', width: 25 },
            { header: 'Cedula de Identidad', key: 'carnet', width: 20 },
            { header: 'Fecha inicio en Brigada', key: 'fecha_inicio', width: 22 },
            { header: 'Fecha Final en Brigada', key: 'fecha_final', width: 22 },
            { header: 'Fecha de Alta', key: 'fecha_alta', width: 18 },
            { header: 'Fecha de Baja', key: 'fecha_baja', width: 18 },
            { header: 'Estado', key: 'estado', width: 15 }
        ];

        worksheet.getRow(1).eachCell((cell) => {
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2D5A31' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} };
        });

        worksheet.addRows(data);

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=Reporte_Oficial_Personal.xlsx');

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error('Error generando Excel:', error);
        res.status(500).json({ error: 'Error generando el archivo Excel' });
    }
};