const express = require('express');
const router = express.Router();
const pool = require('../config/db');

router.get('/config-apk', async (req, res) => {
    try {
        const query = "SELECT valor, activo FROM adm_configuracion WHERE clave = 'URL_APK_CENSO' AND activo = true";
        const result = await pool.query(query);

        if (result.rowCount === 0) {
            return res.json({ mostrar: false, url: '' });
        }

        res.json({
            mostrar: true,
            url: result.rows[0].valor
        });
    } catch (error) {
        res.status(500).json({
            mostrar: false,
            error: 'Error al consultar configuración'
        });
    }
});

module.exports = router;