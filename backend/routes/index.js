import express from 'express';
import usersRouter from './users.route.js';
import authRouter from './auth.route.js';
import matchesRoute from './matches.route.js';

const router = express.Router();

router.use('/users', usersRouter);
router.use('/auth', authRouter);
router.use('/matches', matchesRoute);

export default router;
