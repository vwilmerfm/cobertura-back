const pool = require('../config/db');
const bcrypt = require('bcrypt');

exports.getMunicipiosFilterDepto = async (req, res) => {
    const { cod_depto } = req.params;
    try {
        const query = `
            SELECT id,
                   mpio AS nombre_mpio,
                   cod_depto,
                   cod_prov AS codigo_prov,
                   cod_mpio AS codigo_mpio,
                   concat(cod_depto,cod_prov,cod_mpio) as con_mpio
            FROM cartografia.vw_ca_municipios_ds_5050
            WHERE cod_depto = $1
            ORDER BY cod_mpio;
        `;
        const result = await pool.query(query,  [cod_depto]);
      //  console.log(result.rows)
        res.json(result.rows);

    } catch (error) {
        console.error('Error obteniendo municipios:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.getAreasCensalesFiltroMpio = async (req, res) => {
    const { con_mpio } = req.params;
    try {
        const query = `
           SELECT  superarea_ca,
                areacensal_ca,
                codigo_mpio,
                tipo_area,
                concat(superarea_ca,areacensal_ca) sup_area
           FROM cartografia.vwm_ca_mr_ad_areacensal
           WHERE concat(cod_depto,cod_prov,cod_mpio) =$1 
           order by  areacensal_ca
        `;
        const result = await pool.query(query,  [con_mpio]);
      // console.log(result.rows)
        res.json(result.rows);

    } catch (error) {
        console.error('Error obteniendo area Censal:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.getBrigadasFiltro = async (req, res) => {

    //console.log(req.body);
    const { cod_depto, cod_mpio, cod_area_censal } = req.body;

    try {

        let filtros = [];
        let valores = [];
        let i = 1;

        if (cod_depto) {
            filtros.push(`b.id_departamento = $${i++}`);
            valores.push(parseInt(cod_depto));
        }

        if (cod_mpio) {
            filtros.push(`concat(b.cod_prov,b.cod_mpio) = $${i++}`);
            valores.push(cod_mpio);
        }

        if (cod_area_censal) {
            filtros.push(`b.areacensal_ca = $${i++}`);
            valores.push(cod_area_censal);
        }

        const where = filtros.length ? `AND ${filtros.join(" AND ")}` : "";

        const query = `
        SELECT b.id_brigada,vwac.depto, vwac.mpio, codigo_brigada,
               vwac.cod_depto, vwac.cod_prov, vwac.cod_mpio, vwac.areacensal_ca
        FROM public.ope_brigada b
        JOIN cartografia.vwm_ca_mr_ad_areacensal vwac
        ON vwac.cod_depto::int = b.id_departamento
        AND vwac.cod_mpio = b.cod_mpio
        AND vwac.areacensal_ca = b.areacensal_ca
        WHERE b.estado IN ('ASIGNADO')
        ${where}
        `;

        const result = await pool.query(query, valores);
        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};


exports.getSectorCensalGeom = async (req, res) => {
    const { con_area_ca } = req.params;
  //  console.log(con_area_ca)
    try {
        const query = `  SELECT 
            sec.sec_unico_ca,
            sec.sector_ca,
            sec.total_viv_cpv,
            sec.con_area_ca,
            sec.geojson,
        CASE 
            WHEN EXISTS (
                SELECT 1
                FROM cat_upm cu
                JOIN public.ope_asignacion opa 
                ON cu.id_upm = opa.id_upm
                WHERE cu.codigo = sec.sec_unico_ca and  opa.estado and opa.estadoasig='ASIGNADO'
             ) THEN 1
            ELSE 0
        END AS asignado
        FROM cartografia.vwm_ca_mr_ad_sector sec
         WHERE con_area_ca= $1
         ORDER BY sector_ca;
        
        `;
        const result = await pool.query(query, [con_area_ca]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo los sectores:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};


exports.getSectorAsignado = async (req, res) => {
    const { con_area_ca } = req.params;
    try {
        const query = `
             SELECT 
            sec.sec_unico_ca,
            sec.sector_ca,
            sec.total_viv_cpv,
            sec.con_area_ca,
            sec.geojson,
        CASE 
            WHEN EXISTS (
                SELECT *
                FROM cat_upm cu
                JOIN public.ope_asignacion opa 
                ON cu.id_upm = opa.id_upm
                WHERE cu.codigo = sec.sec_unico_ca and  opa.estado !='ANULADO'and opa.estadoasig='ASIGNADO'
             ) THEN 1
            ELSE 0
        END AS asignado
        FROM cartografia.vwm_ca_mr_ad_sector sec
         WHERE con_area_ca= $1
         ORDER BY sector_ca;
        `;
        const result = await pool.query(query, [con_area_ca]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo los sectores:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};


exports.getSectorAsignadoFiltro = async (req, res) => {


    const { codigo_depto} = req.body;

    try {
       

        const query = `
           
        SELECT 
             oa.id_upm,
                    oa.id_brigada,
                 max(oa.fecini) fecini,
                   max(oa.fecfin) fecfin,
                    ob.codigo_brigada,
                  max(oa.num_bri_asig) num_bri_asig,
                    cu.codigo,
                    sc.cod_depto,
                    sc.con_area_ca,
                    sc.areacensal_ca,
                    sc.total_viv_cpv,                  
    CASE 
        WHEN SUM(CASE WHEN oa.estado = 'DESCARGADO' THEN 1 ELSE 0 END) > 0 
            THEN 'DESCARGADO'
        ELSE MIN(oa.estado)
    END AS estado
    FROM ope_asignacion oa
    JOIN ope_brigada ob ON oa.id_brigada = ob.id_brigada
    JOIN public.cat_upm AS cu ON oa.id_upm = cu.id_upm
    JOIN cartografia.vwm_ca_mr_ad_sector AS sc ON sc.sec_unico_ca = cu.codigo
    WHERE oa.estadoasig = 'ASIGNADO' and  sc.cod_depto = $1
    GROUP BY oa.id_upm, oa.id_brigada, ob.codigo_brigada, cu.codigo ,sc.cod_depto, sc.con_area_ca,
                    sc.areacensal_ca,
                    sc.total_viv_cpv
    ORDER BY ob.codigo_brigada;`
  
        ;

        const result = await pool.query(query, [codigo_depto]);
        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.insertarAsignacion = async (req, res) => {
    if (!req.user || !req.user.username) {
        return res.status(401).json({ error: 'Usuario inválido' });
    }
    const username = req.user.username;
    const payload = req.body;

    if (!Array.isArray(payload) || payload.length === 0) {
        return res.status(400).json({ error: 'Payload inválido' });
    }

    try {
        await pool.query('BEGIN');
        const resultados = [];

        for (const item of payload) {
            const { id_brigada, sec_unico_ca, num_bri_asig, fecha_inicio, fecha_fin } = item;

            const sector = await pool.query(
                `SELECT id_upm FROM public.cat_upm WHERE codigo = $1`,
                [sec_unico_ca]
            );
            if (sector.rows.length === 0) {
                resultados.push({ codigo: sec_unico_ca, status: false, mensaje: 'No existe UPM' });
                continue;
            }

            const id_ca = sector.rows[0].id_upm;
            const usuarios = await pool.query(
                `SELECT id_usuario FROM public.seg_usuario
                 WHERE id_brigada = $1 AND estado = 'ACTIVO' AND id_rol IN (34,35,36)`,
                [id_brigada]
            );
            if (usuarios.rows.length === 0) {
                resultados.push({ codigo: sec_unico_ca, status: false, mensaje: 'No existen usuarios activos' });
                continue;
            }

            const asignaciones = await pool.query(
                `SELECT COUNT(1)::int AS total FROM ope_asignacion
                 WHERE id_upm = $1 AND id_brigada = $2 AND estadoasig = 'ASIGNADO'`,
                [id_ca, id_brigada]
            );

            const ids_usuario = usuarios.rows.map(u => u.id_usuario);
        
            if (asignaciones.rows[0].total === 0) {
                 const result = await pool.query(
                `INSERT INTO ope_asignacion
                 (id_usuario, id_upm, estado, usucre, feccre, exportar, estadoasig, id_brigada,
                  fecini, fecfin, num_bri_asig, gestion, mes, revisita, trimestre, semana, id_panel)
                 SELECT unnest($1::int[]), $2, 'ELABORADO', $3, NOW(), 1, 'ASIGNADO', $4, $5, $6, $7,
                        EXTRACT(YEAR FROM NOW()), EXTRACT(MONTH FROM NOW()), 1,
                        COALESCE((SELECT MAX(trimestre) FROM ope_asignacion), 0) + 1, 1, 1
                 RETURNING id_usuario`,
                [ids_usuario, id_ca, username, id_brigada, fecha_inicio, fecha_fin, num_bri_asig]
            );
            resultados.push({ codigo: sec_unico_ca, status: true, insertados: result.rowCount }); 
               continue;
         }
             else {
        resultados.push({ codigo: sec_unico_ca, status: true, mensaje: 'Ya estaba asignado' });
           continue;
      }     
        }

        await pool.query('COMMIT');
        res.status(201).json({ status: true, mensaje: 'Asignaciones procesadas', resultados });

    } catch (error) {
        await pool.query('ROLLBACK');
        console.error('Error en insertarAsignacion:', error);
        res.status(500).json({ status: false, error: 'Error interno al procesar asignaciones' });
    }
};

exports.eliminarAsignacion = async (req, res) => {
    console.log('hola');
    console.log(req.params);

    const { id_brigada, id_upm } = req.params;
    const idBrigada = parseInt(id_brigada, 10);
    const idUpm = parseInt(id_upm, 10);

      if (!idBrigada || !idUpm) {
    return res.status(400).json({ error: 'brigada o upm inválida' });
  }

    try {
        const query = `
            SELECT count(1) as total
                FROM public.ope_asignacion opa
            JOIN public.enc_informante encin
	        ON encin.id_asignacion = opa.id_asignacion
            WHERE encin.estado = 'ELABORADO' and opa.estado != 'ANULADO' and opa.estadoasig = 'ASIGNADO' and opa.id_upm = $1 AND opa.id_brigada = $2
        `;
        const result = await pool.query(query, [idUpm, idBrigada]);

        console.log(result.rows[0].total)

        if (result.rows[0].total ==0) {
            //console.log('entro')
            await pool.query(
            `UPDATE  ope_asignacion SET estado='ANULADO',  exportar=0, estadoasig='ANULADO'  WHERE id_brigada = $1 AND id_upm = $2`,
            [idBrigada, idUpm]
        );

        return res.json({ 
            status: true,
            message: 'Asignación eliminada' });
  
        }else{
            console.log('no entro')
              return res.status(409).json({
                status: false,
                mensaje: 'No se puede eliminar porque ya tiene registros del informante'
            });     
        }

    } catch (error) {
        console.error('Error eliminando asignación:', error);
        return res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.actualizarAsignacion = async (req, res) => {
    const { id_brigada } = req.body;

    if (!req.user || !req.user.username) {
        return res.status(401).json({ error: 'Usuario inválido' });
    }
    if (!id_brigada) {
        return res.status(400).json({ error: 'Brigada inválida' });
    }

    const username = req.user.username;

    try {
        await pool.query('BEGIN');

        const usuarios = await pool.query(
            `SELECT id_usuario FROM public.seg_usuario
             WHERE id_brigada = $1 AND estado = 'ACTIVO' AND id_rol IN (34,35,36)`,
            [id_brigada]
        );
        if (usuarios.rows.length === 0) {
            await pool.query('ROLLBACK');
            return res.status(400).json({ status: false, mensaje: 'No se encontraron usuarios activos en la brigada' });
        }

        const ids_usuario = usuarios.rows.map(u => u.id_usuario);

        const upms = await pool.query(
            `SELECT DISTINCT id_upm, fecini, fecfin FROM ope_asignacion
             WHERE id_brigada = $1 AND id_upm IS NOT NULL
               AND estado != 'ANULADO' AND estadoasig != 'ANULADO'`,
            [id_brigada]
        );
        if (upms.rows.length === 0) {
            await pool.query('ROLLBACK');
            return res.status(400).json({ status: false, mensaje: 'No se encontraron UPMs válidos para la brigada' });
        }

     insertRes = await pool.query(
      `INSERT INTO ope_asignacion (id_usuario, id_upm, estado, usucre, feccre, exportar, estadoasig, id_brigada, fecini, fecfin,num_bri_asig, gestion, mes, revisita, trimestre, semana, id_panel)
SELECT 
    u.id_usuario,up.id_upm,$1,$2,NOW(),$3,$4,$5,oa.fecini,oa.fecfin,oa.num_bri_asig,EXTRACT(YEAR FROM NOW()),EXTRACT(MONTH FROM NOW()), 1,COALESCE((SELECT MAX(trimestre) FROM ope_asignacion), 0) + 1, 1, 2                 
FROM unnest($6::int[]) AS u(id_usuario)
CROSS JOIN unnest($7::int[]) AS up(id_upm)
JOIN ope_asignacion oa ON oa.id_upm = up.id_upm
WHERE NOT EXISTS (
    SELECT 1
    FROM ope_asignacion o2
    WHERE o2.id_usuario = u.id_usuario 
      AND o2.id_upm = up.id_upm 
      AND o2.estado != 'ANULADO'
)
ON CONFLICT DO NOTHING;
`,
      [
        'ELABORADO',
        username,
        1,
        'ASIGNADO',
        id_brigada,
        ids_usuario,
        upms.rows.map(u => u.id_upm)
      ]
    );        

        await pool.query('COMMIT');

        if (insertRes.rowCount === 0) {
            return res.status(409).json({
                status: false,
                mensaje: 'No se insertaron registros, las asignaciones ya existen'
            });
        }

        res.status(201).json({
            status: true,
            mensaje: `Asignaciones actualizadas correctamente (${insertRes.rowCount} registros)`
        });

    } catch (error) {
        await pool.query('ROLLBACK');
            console.error('Error en actualizarAsignacion:', error);
            res.status(500).json({ error: 'Error interno al procesar actualización', detalle: error.message });
    }
};




