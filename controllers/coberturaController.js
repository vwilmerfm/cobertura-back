const pool = require('../config/db');


exports.getFilterDeptoGeoJson = async (req, res) => {
    const { cod_depto } = req.body;

try {
  const filters = [];
  const params = [];

  if (cod_depto) {
    params.push(cod_depto);
    filters.push(`pre.cod_depto = $${params.length}`);
  }

  const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

  const query = `
    WITH deptos AS (        
      SELECT d.id, d.cod_depto, d.depto, d.geojson 
      FROM cartografia.vwm_ca_lim_depto d                                      
    ),    
    predio AS (  
      SELECT pre.cod_depto, COUNT(id_pred) AS total_planif
      FROM cartografia.vwm_ca_mr_d_predios pre
      ${whereClause}
      GROUP BY pre.cod_depto
    ),
    avance AS (  
      SELECT pre.cod_depto, COUNT(DISTINCT id_predio) AS total_avance
      FROM public.vw_ca_2026_seccion_cero pre
      ${whereClause}
      GROUP BY pre.cod_depto
    ) 
    SELECT 
      d.id,
      d.cod_depto,
      d.depto,
      d.geojson,
      COALESCE(pre.total_planif, 0) AS total_planificado,
      100 AS porcentaje_planif,
      COALESCE(av.total_avance, 0) AS total_avance,
      CASE 
        WHEN COALESCE(pre.total_planif, 0) = 0 THEN 0
        ELSE ROUND(
          (COALESCE(av.total_avance, 0)::numeric * 100 / pre.total_planif), 
          2
        )
      END AS avance_porcentaje
    FROM deptos d
    LEFT JOIN predio pre ON d.cod_depto = pre.cod_depto
    LEFT JOIN avance av ON d.cod_depto = av.cod_depto
    ${cod_depto ? `WHERE d.cod_depto = $1` : ''}
  `;

  const result = await pool.query(query, params);
  res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo al recuperar geojson:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};


exports.getFilterMpioGeoJson = async (req, res) => {
  
    const { cod_depto, cod_prov_mun } = req.body;

try {
  const params = [];
  const filtersM = [];   
  const filtersPre = []; 


  if (cod_depto) {
    params.push(cod_depto);
    filtersM.push(`m.cod_depto = $${params.length}`);
    filtersPre.push(`pre.cod_depto = $${params.length}`);
  }

  if (cod_prov_mun) {
    params.push(cod_prov_mun);
    filtersM.push(`(m.cod_depto || m.cod_prov || m.cod_mpio) = $${params.length}`);
    filtersPre.push(`(pre.cod_depto || pre.cod_prov || pre.cod_mpio) = $${params.length}`);
  }

  const whereM = filtersM.length ? `WHERE ${filtersM.join(' AND ')}` : '';
  const wherePre = filtersPre.length ? `WHERE ${filtersPre.join(' AND ')}` : '';

  const query = `
    WITH mpio AS (
      SELECT 
        m.cod_depto, 
        m.cod_prov, 
        m.cod_mpio,
        m.mpio, 
        m.geojson               
      FROM cartografia.vwm_ca_municipios_ds_5050 m
      ${whereM}
    ),

    predio AS (
      SELECT 
        pre.cod_depto,
        pre.cod_prov, 
        pre.cod_mpio,
        COUNT(id_pred) AS total_planif
      FROM cartografia.vwm_ca_mr_d_predios pre
      ${wherePre}
      GROUP BY pre.cod_depto, pre.cod_prov, pre.cod_mpio
    ),     

    avance AS (  
      SELECT 
        pre.cod_depto,
        pre.cod_prov,
        pre.cod_mpio,
        COUNT(DISTINCT id_predio) AS total_avance
      FROM public.vw_ca_2026_seccion_cero pre
      GROUP BY pre.cod_depto, pre.cod_prov, pre.cod_mpio
    )

    SELECT 
      m.cod_depto,
      m.cod_prov,
      m.cod_mpio,
      m.mpio,
      m.geojson,
      COALESCE(p.total_planif, 0) AS total_planificado,
      100 AS porcentaje_planif,
      COALESCE(av.total_avance, 0) AS total_avance,
      CASE 
        WHEN COALESCE(p.total_planif, 0) = 0 THEN 0
        ELSE ROUND(
          (COALESCE(av.total_avance, 0)::numeric * 100 / p.total_planif), 
          2
        )
      END AS avance_porcentaje
    FROM mpio m
    LEFT JOIN predio p 
      ON m.cod_depto = p.cod_depto
      AND m.cod_prov = p.cod_prov
      AND m.cod_mpio = p.cod_mpio
    LEFT JOIN avance av 
      ON m.cod_depto = av.cod_depto
      AND m.cod_prov = av.cod_prov
      AND m.cod_mpio = av.cod_mpio
  `;

  const result = await pool.query(query, params);
  res.json(result.rows);   

    } catch (error) {
        console.error('Error obteniendo al recuperar geojson:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.getFilterPredioGeoJson = async (req, res) => {
  
    const { sec_unico_ca,con_area_ca } = req.body;

    try {
    let where = '';
    let params = [];

   if (con_area_ca) {
        where = ' AND con_area_ca = $1 ';
        params.push(con_area_ca);
    }

    if (sec_unico_ca) {
        where = 'AND sec_unico_ca = $1';
        params.push(sec_unico_ca);
    }
    

    const query = `      
    WITH predios_asignados AS (
    SELECT DISTINCT 
        cu.codigo,
        op.id_upm,
        pre.id_pred,
        '[' || split_part(replace(replace(pre.geojson,'[',''),']',''), ',', 2) 
        || ',' || split_part(replace(replace(pre.geojson,'[',''),']',''), ',', 1) 
        || ']' as geojson
        ---pre.geojson
    FROM ope_asignacion op 
    JOIN cat_upm cu ON op.id_upm = cu.id_upm
   -- JOIN enc_informante ei ON op.id_asignacion = ei.id_asignacion 
    JOIN cartografia.vwm_ca_mr_d_predios pre ON cu.codigo = pre.sec_unico_ca 
    WHERE op.estadoasig = 'ASIGNADO'
),
estado_upa AS (
    select  distinct on( pre.id_pred)    
        pre.id_pred,
        ee_upa.codigo_respuesta,
        ROW_NUMBER() OVER (PARTITION BY pre.id_pred ORDER BY pre.id_pred) AS ranking    
    FROM enc_encuesta ee_pred
    JOIN cartografia.vwm_ca_mr_d_predios pre ON ee_pred.codigo_respuesta = pre.id_pred
    JOIN enc_informante ei ON ei.id_asignacion = ee_pred.id_asignacion 
                          AND ei.correlativo = ee_pred.correlativo
    JOIN enc_encuesta ee_upa ON ei.id_asignacion = ee_upa.id_asignacion 
                            AND ei.correlativo = ee_upa.correlativo
                            
    JOIN ope_asignacion  oa on oa.id_asignacion =ei.id_asignacion
    WHERE ee_pred.id_pregunta = 0 
      AND ee_pred.observacion = 'EXISTENTE' 
      AND ee_pred.visible IS TRUE
      AND ei.id_nivel = 3 
      AND ei.estado = 'ELABORADO'
      AND ee_upa.id_pregunta = 1003
      AND ee_upa.visible IS true
      and oa.estadoasig='ASIGNADO'
order by  pre.id_pred,ranking desc
),
conteo_upas as(
select id_pred, max(ranking) as maximo
from estado_upa
group by 1
),
 nuevos_upa as (
     SELECT  
   distinct
    sec.con_area_ca,
    cu.codigo,
    ei.id_upm,
ee.codigo_respuesta,
'[' || replace(ee.respuesta, ';', ',') || ']' AS geojson,
    'NUEVO' as estado
FROM enc_encuesta ee
JOIN enc_informante ei   
		on	ee.id_asignacion = ei.id_asignacion
			and ee.correlativo= ei.correlativo  and ei.id_nivel=3  	and ee.id_pregunta = 0 
			and ee.observacion ='NUEVO' 
			and ee.visible =true
join ope_asignacion oa on oa.id_asignacion=ee.id_asignacion and oa.estadoasig='ASIGNADO'
  JOIN enc_encuesta ee_upa ON ei.id_asignacion = ee_upa.id_asignacion 
      AND ei.correlativo = ee_upa.correlativo and ee_upa.id_pregunta=1003 and ee_upa.codigo_respuesta='1'	 and ee_upa.visible=true
			and ee.id_pregunta = 0 
			and ee.observacion ='NUEVO' 
			and ee.visible =true
			and ei.estado='ELABORADO'
join cat_upm cu 
		on ei.id_upm = cu.id_upm 
JOIN cartografia.vwm_ca_mr_ad_sector sec ON cu.codigo  = sec.sec_unico_ca  
)
select * from (select con_area_ca, sec_unico_ca,id_upm ,id_pred, '[' || split_part(replace(replace(geojson,'[',''),']',''), ',', 2) 
        || ',' || split_part(replace(replace(geojson,'[',''),']',''), ',', 1) 
        || ']' as 
geojson,estado,color,
		(case when maximo is null then 1 else maximo end) as nro_upas
from (
select mat_pre.con_area_ca, mat_pre.sec_unico_ca,asig.id_upm ,mat_pre.id_pred,mat_pre.geojson,
   CASE 
        WHEN asig.estado is null THEN 'SIN ASIGNAR' 
        else asig.estado
    END AS estado,
       CASE 
        WHEN asig.color  is null THEN '#6c757d' 
        else asig.color
    END AS color,
    cou.maximo 
    from cartografia.vwm_ca_mr_d_predios mat_pre left join  (
SELECT 
    pa.codigo,
    pa.id_upm,
    pa.id_pred,
    pa.geojson,
    CASE 
        WHEN eu.codigo_respuesta = '1' THEN 'CON UPA' 
        WHEN eu.codigo_respuesta = '2' THEN 'SIN UPA' 
        ELSE 'ASIGNADO' 
    END AS estado,    
     CASE 
        WHEN eu.codigo_respuesta = '1' THEN '#28a745' 
        WHEN eu.codigo_respuesta = '2' THEN '#dc3545' 
        ELSE '#1a6eff' 
    END AS color
FROM predios_asignados pa
LEFT JOIN estado_upa eu ON pa.id_pred = eu.id_pred) asig on asig.id_pred=mat_pre.id_pred
left join conteo_upas cou on cou.id_pred = mat_pre.id_pred )
union all
select *,'#ffc107' color, 1 as maximo  from nuevos_upa)
where 1=1  
     ${where};`;
        const result = await pool.query(query, params);
        res.json(result.rows);
        

    } catch (error) {
        console.error('Error obteniendo al recuperar geojson:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};
    exports.getVariacion = async (req, res) => {
  const { cod_depto, cod_mpio, con_area, sec_unico_ca } = req.body;
  try {
    const params = [];
    const filtersAvance = [];
    const filtersPlanif = [];

    if (cod_depto) {
      params.push(cod_depto);
      filtersAvance.push(`ac.cod_depto = $${params.length}`);
      filtersPlanif.push(`pre.cod_depto = $${params.length}`);
    }

    if (cod_mpio) {
      params.push(cod_mpio);
      filtersAvance.push(`(ac.cod_depto || ac.cod_prov || ac.cod_mpio) = $${params.length}`);
      filtersPlanif.push(`(pre.cod_depto || pre.cod_prov || pre.cod_mpio) = $${params.length}`);
    }

    if (con_area) {
      params.push(con_area);
      filtersAvance.push(`ac.con_area_ca = $${params.length}`);
      filtersPlanif.push(`pre.con_area_ca = $${params.length}`);
    }

    if (sec_unico_ca) {
      params.push(sec_unico_ca);
      filtersAvance.push(`ac.sector = $${params.length}`);
      filtersPlanif.push(`pre.sec_unico_ca  = $${params.length}`);
    }

    const whereAvance = filtersAvance.length
      ? `WHERE ${filtersAvance.join(' AND ')}`
      : '';

    const wherePlanif = filtersPlanif.length
      ? `WHERE ${filtersPlanif.join(' AND ')}`
      : '';

    const query = `
      WITH avance AS (
        SELECT COUNT(DISTINCT ac.id_predio) AS total_avance
        FROM public.vw_ca_2026_seccion_cero ac
        ${whereAvance}
      ),
      planif AS (
        SELECT COUNT(pre.id_pred) AS total_planif
        FROM cartografia.vwm_ca_mr_d_predios pre
        ${wherePlanif}
      )
      SELECT 
        total_planif,
        total_avance,
        CASE 
          WHEN total_planif = 0 THEN 0
          ELSE ROUND(
            ((total_avance - total_planif)::numeric / total_planif) * 100, 
            2
          )
        END AS variacion
      FROM avance, planif;
    `;

    const result = await pool.query(query, params);
    res.json(result.rows);

    } catch (error) {
        console.error('Error obteniendo al recuperar geojson:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};


exports.getEstadoUC = async (req, res) => {
const { cod_depto, con_mpio, con_area_ca, sec_unico_ca } = req.body;

try {
  const params = [];

  const filtersPredios = [];
  const filtersAvance = [];

  // 🔹 cod_depto
  if (cod_depto) {
    params.push(cod_depto);
    filtersPredios.push(`pre.cod_depto = $${params.length}`);
    filtersAvance.push(`pre.cod_depto = $${params.length}`);
  }

  if (con_mpio) {
    params.push(con_mpio);
    filtersPredios.push(`(pre.cod_depto || pre.cod_prov || pre.cod_mpio) = $${params.length}`);
    filtersAvance.push(`(pre.cod_depto || pre.cod_prov || pre.cod_mpio) = $${params.length}`);
  }

  if (con_area_ca) {
    params.push(con_area_ca);
    filtersPredios.push(`pre.con_area_ca = $${params.length}`);
    filtersAvance.push(`pre.con_area_ca = $${params.length}`);
  }

  if (sec_unico_ca) {
    params.push(sec_unico_ca);
    filtersPredios.push(`pre.sec_unico_ca = $${params.length}`);
    filtersAvance.push(`pre.sector = $${params.length}`);
  }

  const wherePredios = filtersPredios.length ? `WHERE ${filtersPredios.join(' AND ')}` : '';
  const whereAvance = filtersAvance.length ? `WHERE ${filtersAvance.join(' AND ')}` : '';

  const query = `
    WITH upa AS (
      SELECT
        COUNT(DISTINCT pre.id_predio) FILTER (WHERE a_01 = 'Si' AND observacion = 'EXISTENTE') AS con_upa,
        COUNT(DISTINCT pre.id_predio) FILTER (WHERE a_01 = 'No' AND observacion = 'EXISTENTE') AS sin_upa,
        COUNT(DISTINCT (pre.id_predio || '-' || pre.json_predio ||'-' || pre.sector  )) FILTER (WHERE a_01 = 'Si' AND observacion = 'NUEVO') AS nuevos,
        COUNT(DISTINCT pre.id_predio) FILTER (WHERE observacion = 'EXISTENTE') AS upas_existente
      FROM public.vw_ca_2026_seccion_cero pre
      ${whereAvance}
    ),

    tot AS (
      SELECT
        COUNT(DISTINCT pre.id_pred) AS total,
        COUNT(DISTINCT pre.id_pred) FILTER (
          WHERE oa.id_upm IS NOT NULL AND oa.estadoasig = 'ASIGNADO'
        ) AS asignado
      FROM cartografia.vwm_ca_mr_d_predios pre
      LEFT JOIN cat_upm cu ON pre.sec_unico_ca = cu.codigo
      LEFT JOIN ope_asignacion oa ON cu.id_upm = oa.id_upm
      ${wherePredios}
    )

    SELECT * FROM (
      SELECT 'TOTAL' AS nombre, total, 1 AS ordenar FROM tot
      UNION ALL
      SELECT 'ASIGNADO', (tot.asignado - upa.upas_existente), 2 FROM tot, upa
      UNION ALL
      SELECT 'CON UPA', con_upa, 3 FROM upa
      UNION ALL
      SELECT 'SIN UPA', sin_upa, 4 FROM upa
      UNION ALL
      SELECT 'NUEVO', nuevos, 5 FROM upa
    ) t
    ORDER BY ordenar;
  `;

  const result = await pool.query(query, params);
  res.json(result.rows);


    } catch (error) {
        console.error('Error obteniendo al recuperar geojson:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};




exports.getTipoProd = async (req, res) => {
   const { cod_depto, con_mpio, con_area_ca, sec_unico_ca } = req.body;

try {
  const params = [];
  const filters = [];

  if (cod_depto) {
    params.push(cod_depto);
    filters.push(`pre.cod_depto = $${params.length}`);
  }

  if (con_mpio) {
    params.push(con_mpio);
    filters.push(`(pre.cod_depto || pre.cod_prov || pre.cod_mpio) = $${params.length}`);
  }

  if (con_area_ca) {
    params.push(con_area_ca);
    filters.push(`pre.con_area_ca = $${params.length}`);
  }

  if (sec_unico_ca) {
    params.push(sec_unico_ca);
    filters.push(`pre.sector = $${params.length}`);
  }

  const whereClause = filters.length
    ? `WHERE ${filters.join(' AND ')}`
    : '';

  const query = `
    SELECT nombre, total
    FROM (
      SELECT
        COUNT(DISTINCT pre.id_predio) FILTER (WHERE a_05 = 'Productor.') AS productor,
        COUNT(DISTINCT pre.id_predio) FILTER (WHERE a_05 = 'Establecimiento.') AS establecimiento
      FROM public.vw_ca_2026_seccion_cero pre
      ${whereClause}
    ) t
    CROSS JOIN LATERAL (
      VALUES 
        ('Productor', productor),
        ('Establecimiento', establecimiento)
    ) AS v(nombre, total);
  `;

  const result = await pool.query(query, params);
  res.json(result.rows);

    } catch (error) {
        console.error('Error obteniendo al recuperar geojson:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};



exports.getAreaGeom = async (req, res) => {
  const { con_area_ca, con_mpio } = req.body;
  try {
     
     let where = '';
     let params = [];

    if (con_mpio) {
     params.push(con_mpio);
      where = where+' AND are.codigo_mpio = $1';
      
    }

    if (con_area_ca) {
      params.push(con_area_ca);
      where = where+' AND are.con_area_ca = $2';
    }


    const query = `
      SELECT *
      FROM cartografia.vwm_ca_mr_ad_areacensal are
      WHERE 1=1 ${where}
    `;

    const result = await pool.query(query, params);
    res.json(result.rows);
   

  } catch (error) {
    console.error('Error obteniendo geojson:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
};
exports.getPreguntasGeom = async (req, res) => {
  const { cod_mpio, con_area_ca, sec_unico_ca, id_predio } = req.body;

  try {
    const query = `
      SELECT *
      FROM public.fn_ca_2026_seccion_cero(null,$1, $2, $3, $4)
    `;

    const params = [
      cod_mpio || null,
      con_area_ca || null,
      sec_unico_ca || null,
      id_predio || null
    ];

    const result = await pool.query(query, params);

    res.json(result.rows);

  } catch (error) {
    console.error('Error obteniendo geojson:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
};