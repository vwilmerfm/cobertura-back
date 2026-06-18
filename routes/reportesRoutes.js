const express = require('express');
const router = express.Router();
const reportesController = require('../controllers/reportesController');
const { verificarToken } = require('../middleware/authMiddleware');

router.get('/personal', verificarToken, reportesController.getReportePersonalTabla);
router.get('/personal/excel', verificarToken, reportesController.descargarReporteExcel);

module.exports = router;