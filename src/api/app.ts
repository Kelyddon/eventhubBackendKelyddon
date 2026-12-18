import express from 'express';
import cookieParser from 'cookie-parser';
import container from './config/dependency-injection';
import { errorHandler } from './middlewares/error-handler.middleware';
import { loginRateLimiter, registerRateLimiter } from './middlewares/rate-limit.middleware';
import { authRouter } from './routes/auth.routes';
import { eventRouter } from './routes/event.routes';

const app = express();

app.locals.container = container;
app.post("/auth/register", registerRateLimiter);
app.post("/auth/login", loginRateLimiter);
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({extended: true}))

app.use("/auth", authRouter);
app.use("/events", eventRouter);
app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

export default app;