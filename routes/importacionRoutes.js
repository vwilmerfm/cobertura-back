const express = require('express');
const router = express.Router();
const importacionController = require('../controllers/importacionController');
const { verificarToken } = require('../middleware/authMiddleware');
const multer = require('multer');

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

router.post('/personal', verificarToken, upload.single('archivoExcel'), importacionController.importarPersonal);

module.exports = router;