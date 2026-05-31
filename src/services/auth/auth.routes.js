'use strict';

const express = require('express');
const { body, validationResult } = require('express-validator');
const authService = require('./auth.service');
const { authenticate } = require('../../middleware/authenticate');

const router = express.Router();

const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

// POST /api/v1/auth/register
router.post('/register', [
  body('documentId').trim().notEmpty().withMessage('Documento requerido'),
  body('fullName').trim().isLength({ min: 3, max: 100 }).withMessage('Nombre inválido'),
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  body('password').isLength({ min: 8 }).withMessage('Contraseña mínimo 8 caracteres')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('Contraseña debe tener mayúscula, minúscula y número'),
], handleValidation, async (req, res, next) => {
  try {
    const user = await authService.register(req.body);
    res.status(201).json({ message: 'Usuario registrado exitosamente.', user });
  } catch (err) { next(err); }
});

// POST /api/v1/auth/login
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
], handleValidation, async (req, res, next) => {
  try {
    const { token, user } = await authService.login({
      ...req.body,
      ipAddress: req.ip
    });
    res.json({ token, user });
  } catch (err) { next(err); }
});

// GET /api/v1/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await authService.getUserById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });
    res.json({ user });
  } catch (err) { next(err); }
});

module.exports = router;
