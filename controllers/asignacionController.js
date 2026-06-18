const pool = require('../config/db');
const bcrypt = require('bcrypt');

const MAPA_ABREVIATURAS = {
    '01': 'CH',
    '02': 'LP',
    '03': 'CB',
    '04': 'OR',
    '05': 'PT',
    '06': 'TJ',
    '07': 'SC',
    '08': 'BE',
    '09': 'PA'
};

exports.getDepartamentos = async (req, res) => {
    try {
        const query = `
            SELECT id,
                   depto AS nombre_depto,
                   cod_depto AS codigo_depto
            FROM cartografia.vw_ca_lim_depto
            ORDER BY codigo_depto;
        `;
        const result = await pool.query(query);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo departamentos:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.getProvincias = async (req, res) => {
    const { cod_depto } = req.params;
    try {
        const query = `
            SELECT id,
                   prov AS nombre_prov,
                   cod_depto AS codigo_depto,
                   cod_prov AS codigo_prov
            FROM cartografia.vw_ca_lim_prov
            WHERE CAST(cod_depto AS INTEGER) = $1
            ORDER BY cod_prov;
        `;
        const result = await pool.query(query, [parseInt(cod_depto, 10)]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo provincias:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.getMunicipios = async (req, res) => {
    const { cod_prov } = req.params;
    try {
        const query = `
            SELECT id,
                   mpio AS nombre_mpio,
                   cod_prov AS codigo_prov,
                   cod_mpio AS codigo_mpio
            FROM cartografia.vw_ca_municipios_ds_5050
            WHERE CAST(cod_prov AS INTEGER) = $1
            ORDER BY cod_mpio;
        `;
        const result = await pool.query(query, [parseInt(cod_prov, 10)]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo municipios:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.getAreasCensales = async (req, res) => {
    const { cod_mpio } = req.params;
    try {
        const query = `
            SELECT gid as id,
                   areacensal_ca AS nombre_area,
                   cod_mpio AS codigo_mpio,
                   codigo_mpio AS codigo_mpio_full
            FROM cartografia.vw_ca_mr_ad_areacensal
            WHERE CAST(cod_mpio AS INTEGER) = $1
            ORDER BY areacensal_ca;
        `;
        const result = await pool.query(query, [parseInt(cod_mpio, 10)]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo áreas censales:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.crearBrigada = async (req, res) => {
    const { id_departamento, cod_depto, cod_prov, cod_mpio, cod_area_censal } = req.body;
    const usucre = req.user.username;

    try {
        const countQuery = `
            SELECT COALESCE(MAX(id_brigada), 0) + 1 as siguiente_nro 
            FROM ope_brigada 
            WHERE id_departamento = $1
        `;

        const countResult = await pool.query(countQuery, [id_departamento]);
        const correlativo = countResult.rows[0].siguiente_nro;

        const deptoStr = String(cod_depto).padStart(2, '0');
        const abrevDepto = MAPA_ABREVIATURAS[deptoStr] || 'XX';
        const prefijo = `B${abrevDepto}`;

        const codigo_brigada = `${prefijo}-${deptoStr}/${cod_mpio}/${cod_area_censal}-${correlativo}`;

        const insertQuery = `
            INSERT INTO ope_brigada (
                id_departamento, 
                id_proyecto, 
                codigo_brigada, 
                estado, 
                usucre, 
                feccre,
                cod_mpio,
                areacensal_ca,
                cod_prov
            ) 
            VALUES ($1, 17, $2, 'CREADO', $3, NOW(), $4, $5, $6) 
            RETURNING id_brigada, codigo_brigada;
        `;

        const values = [
            id_departamento,
            codigo_brigada,
            usucre,
            cod_mpio,
            cod_area_censal,
            cod_prov
        ];

        const insertResult = await pool.query(insertQuery, values);

        res.status(201).json({
            mensaje: 'Brigada creada exitosamente',
            brigada: insertResult.rows[0]
        });

    } catch (error) {
        console.error('Error al crear la brigada:', error);
        res.status(500).json({ error: 'Error interno al crear la brigada' });
    }
};

exports.getBrigadas = async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || '';
    const offset = (page - 1) * limit;

    try {
        let whereClause = `WHERE b.id_proyecto = 17 AND b.estado IN ('CREADO', 'ASIGNADO')`;
        let queryParams = [];

        if (search) {
            whereClause += ` AND (b.codigo_brigada ILIKE $1 OR m.mpio ILIKE $1 OR b.estado ILIKE $1)`;
            queryParams.push(`%${search}%`);
        }

        const countQuery = `
            SELECT COUNT(*)
            FROM ope_brigada b
            LEFT JOIN cartografia.vw_ca_lim_depto d ON d.id = b.id_departamento
            LEFT JOIN cartografia.vw_ca_lim_prov p ON p.cod_depto = d.cod_depto AND p.cod_prov IN (d.cod_depto || b.cod_prov, b.cod_prov)
            LEFT JOIN cartografia.vw_ca_municipios_ds_5050 m ON m.cod_depto = d.cod_depto AND m.cod_prov = p.cod_prov AND m.cod_mpio IN (d.cod_depto || b.cod_prov || b.cod_mpio, b.cod_mpio)
            ${whereClause}
        `;

        const countResult = await pool.query(countQuery, queryParams);
        const totalItems = parseInt(countResult.rows[0].count, 10);

        const query = `
            SELECT
                b.id_brigada, b.codigo_brigada, b.estado, b.id_departamento,
                d.depto AS departamento, p.prov AS provincia, m.mpio AS municipio,
                b.areacensal_ca,
                EXISTS (
                    SELECT 1 FROM monitoreo.seg_usuario_historial h
                    WHERE h.id_brigada = b.id_brigada AND h.tipo_accion IN ('UPDATE', 'DELETE')
                ) AS tiene_modificaciones
            FROM ope_brigada b
            LEFT JOIN cartografia.vw_ca_lim_depto d ON d.id = b.id_departamento
            LEFT JOIN cartografia.vw_ca_lim_prov p ON p.cod_depto = d.cod_depto AND p.cod_prov IN (d.cod_depto || b.cod_prov, b.cod_prov)
            LEFT JOIN cartografia.vw_ca_municipios_ds_5050 m ON m.cod_depto = d.cod_depto AND m.cod_prov = p.cod_prov AND m.cod_mpio IN (d.cod_depto || b.cod_prov || b.cod_mpio, b.cod_mpio)
            ${whereClause}
            ORDER BY b.feccre DESC
            LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2};
        `;

        queryParams.push(limit, offset);

        const result = await pool.query(query, queryParams);

        const brigadas = result.rows.map(b => ({
            ...b,
            rol: 'Sin Asignar',
            jefe: 'Por definir'
        }));

        res.json({
            data: brigadas,
            total: totalItems,
            page: page,
            totalPages: Math.ceil(totalItems / limit)
        });
    } catch (error) {
        console.error('Error al listar brigadas:', error);
        res.status(500).json({ error: 'Error interno al listar brigadas' });
    }
};

exports.getPersonalPorBrigada = async (req, res) => {
    const { codigo_brigada } = req.query;

    try {
        const brigadaQuery = `
            SELECT id_departamento, cod_prov, cod_mpio, areacensal_ca 
            FROM ope_brigada 
            WHERE codigo_brigada = $1
        `;
        const brigadaRes = await pool.query(brigadaQuery, [codigo_brigada]);

        if (brigadaRes.rowCount === 0) {
            return res.status(404).json({ error: 'Brigada no encontrada' });
        }

        const { id_departamento, cod_prov, cod_mpio, areacensal_ca } = brigadaRes.rows[0];

        const query = `
            SELECT p.id_persona, p.nombre, p.paterno, p.materno, p.carnet, p.expedicion, p.cargo_actual
            FROM seg_persona p
            LEFT JOIN seg_usuario u ON p.id_persona = u.id_persona AND u.estado = 'ACTIVO'
            WHERE p.id_departamento = $1
              AND p.id_provincia = $2
              AND p.id_municipio = $3
              AND p.id_area_censal = $4
              AND u.id_usuario IS NULL
              AND p.estado IN ('ELABORADO', 'ACTIVO')
            ORDER BY p.paterno, p.materno;
        `;

        const values = [
            parseInt(id_departamento, 10),
            parseInt(cod_prov, 10),
            parseInt(cod_mpio, 10),
            parseInt(areacensal_ca, 10)
        ];

        const result = await pool.query(query, values);

        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener personal:', error);
        res.status(500).json({ error: 'Error interno al consultar personal disponible' });
    }
};

exports.getRolesBrigada = async (req, res) => {
    try {
        const rolesEnv = process.env.ROLES_BRIGADA.split(',');

        const query = `
            SELECT id_rol, descripcion, sigla
            FROM seg_rol
            WHERE id_rol = ANY($1::int[]) AND (estado = 'ELABORADO' OR estado = 'ACTIVO')
            ORDER BY descripcion DESC; 
        `;

        const result = await pool.query(query, [rolesEnv]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener roles:', error);
        res.status(500).json({ error: 'Error interno al consultar roles' });
    }
};

exports.asignarPersonalBrigada = async (req, res) => {
    const { id_brigada, codigo_brigada, personal } = req.body;
    const usucre = req.user.username;
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const deptoCode = codigo_brigada.split('-')[1].split('/')[0];
        const id_departamento = parseInt(deptoCode, 10);

        let asignacionesGeneradas = [];

        for (const p of personal) {
            const salt = await bcrypt.genSalt(8);
            const hashedPassword = await bcrypt.hash(p.password, salt);

            const insertUsuarioQuery = `
                INSERT INTO seg_usuario (
                    id_departamento, login, password, id_persona, fecha_vigente,
                    estado, usucre, feccre, id_rol, id_brigada
                ) VALUES (
                    $1, $2, $3, $4, NOW() + INTERVAL '1 year',
                    'ACTIVO', $5, NOW(), $6, $7
                ) RETURNING id_usuario;
            `;
            const resultUser = await client.query(insertUsuarioQuery, [
                id_departamento, p.login, hashedPassword, p.id_persona,
                usucre, p.id_rol, id_brigada
            ]);

            const id_usuario_creado = resultUser.rows[0].id_usuario;

            await client.query(
                `UPDATE seg_persona SET id_usuario = $1, id_rol = $2 WHERE id_persona = $3`,
                [id_usuario_creado, p.id_rol, p.id_persona]
            );

            asignacionesGeneradas.push({
                id_persona: p.id_persona,
                id_usuario: id_usuario_creado
            });
        }

        await client.query(`UPDATE ope_brigada SET estado = 'ASIGNADO' WHERE id_brigada = $1`, [id_brigada]);
        await client.query('COMMIT');

        res.status(201).json({
            mensaje: 'Personal de brigada asignado correctamente',
            asignaciones: asignacionesGeneradas
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error al realizar la asignación de personal:', error);
        if (error.code === '23505') {
            return res.status(409).json({ error: 'El nombre de usuario (login) ya existe en la base de datos. Intente con otro.' });
        }
        res.status(500).json({ error: 'Error interno en la base de datos al asignar personal' });
    } finally {
        client.release();
    }
};

exports.getPersonalAsignado = async (req, res) => {
    const { id_brigada } = req.params;

    try {
        const query = `
            SELECT 
                p.nombre, p.paterno, p.materno, p.carnet, p.expedicion, p.cargo_actual,
                u.estado AS estadoasig, 
                u.feccre AS fecha_alta, 
                CASE WHEN u.estado = 'INACTIVO' THEN u.fecmod ELSE NULL END AS fecha_inactivo,
                r.descripcion AS rol,
                u.login AS usuario
            FROM seg_usuario u
            INNER JOIN seg_persona p ON u.id_persona = p.id_persona
            LEFT JOIN seg_rol r ON u.id_rol = r.id_rol
            WHERE u.id_brigada = $1 AND u.estado IN ('ACTIVO', 'INACTIVO')
            ORDER BY 
                CASE WHEN r.id_rol = 36 THEN 1 ELSE 2 END, 
                p.paterno, p.materno;
        `;

        const result = await pool.query(query, [id_brigada]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener detalle de personal:', error);
        res.status(500).json({ error: 'Error interno al consultar detalle de asignación' });
    }
};

exports.getPersonalParaEdicion = async (req, res) => {
    const { id_brigada} = req.query;

    try {
        const brigadaQuery = `
            SELECT id_departamento, cod_prov, cod_mpio, areacensal_ca 
            FROM ope_brigada 
            WHERE id_brigada = $1
        `;
        const brigadaRes = await pool.query(brigadaQuery, [id_brigada]);

        if (brigadaRes.rowCount === 0) {
            return res.status(404).json({ error: 'Brigada no encontrada' });
        }

        const { id_departamento, cod_prov, cod_mpio, areacensal_ca } = brigadaRes.rows[0];

        const cod_depto = parseInt(id_departamento, 10);
        const prov = parseInt(cod_prov, 10);
        const mpio = parseInt(cod_mpio, 10);
        const area = parseInt(areacensal_ca, 10);

        const query = `
            WITH assigned AS (
                SELECT p.id_persona, p.nombre, p.paterno, p.materno, p.carnet, p.expedicion, p.cargo_actual,
                       true as is_assigned, u.login, u.id_rol, u.id_usuario
                FROM seg_usuario u
                JOIN seg_persona p ON u.id_persona = p.id_persona
                WHERE u.id_brigada = $1 AND u.estado = 'ACTIVO'
            ),
            available AS (
                SELECT p.id_persona, p.nombre, p.paterno, p.materno, p.carnet, p.expedicion, p.cargo_actual,
                       false as is_assigned, null as login, null::int as id_rol, null::int as id_usuario
                FROM seg_persona p
                LEFT JOIN seg_usuario u ON p.id_persona = u.id_persona AND u.estado = 'ACTIVO'
                WHERE p.id_departamento = $2 AND p.id_provincia = $3 AND p.id_municipio = $4 AND p.id_area_censal = $5
                  AND (u.id_usuario IS NULL OR u.estado = 'REMOVIDO')
                  AND p.estado IN ('ELABORADO', 'ACTIVO')
                  AND p.id_persona NOT IN (SELECT id_persona FROM assigned)
            )
            SELECT * FROM assigned
            UNION ALL
            SELECT * FROM available
            ORDER BY is_assigned DESC, paterno, materno;
        `;

        const result = await pool.query(query, [id_brigada, cod_depto, prov, mpio, area]);
        res.json(result.rows);

    } catch (error) {
        console.error('Error al obtener personal para edición:', error);
        res.status(500).json({ error: 'Error interno' });
    }
};

exports.getHistorialBrigada = async (req, res) => {
    const { id_brigada } = req.params;

    try {
        const query = `
            SELECT 
                p.nombre, p.paterno, p.materno, p.carnet,
                r.descripcion AS rol,
                h.estado,
                h.tipo_accion,
                h.fecha_registro_historial AS fecha_accion,
                h.usucre AS responsable_asignacion,
                h.usumod AS responsable_modificacion
            FROM monitoreo.seg_usuario_historial h
            INNER JOIN seg_persona p ON h.id_persona = p.id_persona
            LEFT JOIN seg_rol r ON h.id_rol = r.id_rol
            WHERE h.id_brigada = $1
            ORDER BY h.fecha_registro_historial DESC; 
        `;

        const result = await pool.query(query, [id_brigada]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener historial de la brigada:', error);
        res.status(500).json({ error: 'Error interno al consultar el historial' });
    }
};

exports.editarPersonalBrigada = async (req, res) => {
    const { id_brigada, personal } = req.body;
    const usucre = req.user.username;
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const resDepto = await client.query(`SELECT id_departamento FROM ope_brigada WHERE id_brigada = $1`, [id_brigada]);
        const id_departamento = resDepto.rows[0].id_departamento;

        for (const p of personal) {

            if (p.action === 'NUEVO') {
                // si la persona ya tiene un historial en seg_usuario es decir si fue removido antes
                const checkUser = await client.query(`SELECT id_usuario FROM seg_usuario WHERE id_persona = $1`, [p.id_persona]);

                const salt = await bcrypt.genSalt(8);
                const hashedPassword = await bcrypt.hash(p.password, salt);
                let id_user;

                if (checkUser.rowCount > 0) {
                    // para evitar el error de "login ya existe" reutilizar su registro
                    id_user = checkUser.rows[0].id_usuario;
                    await client.query(`
                        UPDATE seg_usuario 
                        SET estado = 'ACTIVO', login = $1, password = $2, id_rol = $3, id_brigada = $4, usumod = $5, fecmod = NOW() 
                        WHERE id_usuario = $6
                    `, [p.login, hashedPassword, p.id_rol, id_brigada, usucre, id_user]);
                } else {
                    // nuevo insert
                    const resUser = await client.query(`
                        INSERT INTO seg_usuario (id_departamento, login, password, id_persona, fecha_vigente, estado, usucre, feccre, id_rol, id_brigada)
                        VALUES ($1, $2, $3, $4, NOW() + INTERVAL '1 year', 'ACTIVO', $5, NOW(), $6, $7) RETURNING id_usuario;
                    `, [id_departamento, p.login, hashedPassword, p.id_persona, usucre, p.id_rol, id_brigada]);
                    id_user = resUser.rows[0].id_usuario;
                }

                await client.query(`UPDATE seg_persona SET id_usuario = $1, id_rol = $2 WHERE id_persona = $3`, [id_user, p.id_rol, p.id_persona]);

            } else if (p.action === 'REMOVER') {
                await client.query(`UPDATE seg_usuario SET estado = 'REMOVIDO', fecmod = NOW(), usumod = $1 WHERE id_usuario = $2`, [usucre, p.id_usuario]);
                await client.query(`UPDATE seg_persona SET id_usuario = -1, id_rol = -1 WHERE id_persona = $1`, [p.id_persona]);

            } else if (p.action === 'INACTIVO') {
                await client.query(`UPDATE seg_usuario SET estado = 'INACTIVO', fecmod = NOW(), usumod = $1 WHERE id_usuario = $2`, [usucre, p.id_usuario]);
                await client.query(`UPDATE seg_persona SET estado = 'INACTIVO', fecmod = NOW(), usumod = $1 WHERE id_persona = $2`, [usucre, p.id_persona]);

            } else if (p.action === 'MANTENER') {
                const checkDb = await client.query(`SELECT login, id_rol FROM seg_usuario WHERE id_usuario = $1`, [p.id_usuario]);
                const dbUser = checkDb.rows[0];

                const huboCambioPassword = p.password && p.password.trim() !== '';
                const huboCambioLogin = dbUser.login !== p.login;
                const huboCambioRol = dbUser.id_rol != p.id_rol;

                if (huboCambioPassword || huboCambioLogin || huboCambioRol) {
                    if (huboCambioPassword) {
                        const salt = await bcrypt.genSalt(8);
                        const hashedPassword = await bcrypt.hash(p.password, salt);
                        await client.query(
                            `UPDATE seg_usuario SET id_rol = $1, password = $2, login = $3, usumod = $4, fecmod = NOW() WHERE id_usuario = $5`,
                            [p.id_rol, hashedPassword, p.login, usucre, p.id_usuario]
                        );
                    } else {
                        await client.query(
                            `UPDATE seg_usuario SET id_rol = $1, login = $2, usumod = $3, fecmod = NOW() WHERE id_usuario = $4`,
                            [p.id_rol, p.login, usucre, p.id_usuario]
                        );
                    }
                    await client.query(`UPDATE seg_persona SET id_rol = $1, usumod = $2, fecmod = NOW() WHERE id_persona = $3`, [p.id_rol, usucre, p.id_persona]);
                }
                // si no hubo cambios, lo ignoramos
            }
        }

        await client.query('COMMIT');
        res.status(200).json({ mensaje: 'Personal de brigada editado correctamente' });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error al editar:', error);
        if (error.code === '23505')
            return res.status(409).json({ error: 'El nombre de usuario (login) ya existe.' });
        res.status(500).json({ error: 'Error interno en la base de datos' });
    } finally {
        client.release();
    }
};

exports.getMunicipiosPorDepto = async (req, res) => {
    const { cod_depto } = req.params;
    try {
        const query = `
            SELECT id,
                   mpio AS nombre_mpio,
                   cod_depto AS codigo_depto,
                   cod_mpio AS codigo_mpio
            FROM cartografia.vw_ca_municipios_ds_5050
            WHERE CAST(cod_depto AS INTEGER) = $1
            ORDER BY codigo_depto, cod_prov, codigo_mpio;
        `;
        const result = await pool.query(query, [parseInt(cod_depto, 10)]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo municipios por depto:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};