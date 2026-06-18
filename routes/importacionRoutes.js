const express = require('express');
const router = express.Router();
const importacionController = require('../controllers/importacionController');
const { verificarToken } = require('../middleware/authMiddleware');
const multer = require('multer');

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

router.get('/plantilla-personal', verificarToken, importacionController.descargarPlantillaPersonal);
router.post('/personal', verificarToken, upload.single('archivoExcel'), importacionController.importarPersonal);
router.get('/plantilla-brigadas', verificarToken, importacionController.descargarPlantillaBrigadas);
router.post('/brigadas', verificarToken, upload.single('file'), importacionController.importarBrigadas);

module.exports = router;