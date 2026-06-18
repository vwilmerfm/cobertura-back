const express = require('express');
const router = express.Router();

const coberturaController = require('../controllers/coberturaController');
const { verificarToken } = require('../middleware/authMiddleware');


router.post('/getFilterDeptoGeoJson', verificarToken, coberturaController.getFilterDeptoGeoJson);
router.post('/getFilterMpioGeoJson', verificarToken, coberturaController.getFilterMpioGeoJson);
router.post('/getFilterPredioGeoJson', verificarToken, coberturaController.getFilterPredioGeoJson);
router.post('/getVariacion', verificarToken, coberturaController.getVariacion);
router.post('/getEstadouc', verificarToken, coberturaController.getEstadoUC);
router.post('/getTipoProd', verificarToken, coberturaController.getTipoProd);
router.post('/getAreaGeom', verificarToken, coberturaController.getAreaGeom);
router.post('/getPreguntasGeom', verificarToken, coberturaController.getPreguntasGeom);






module.exports = router;
