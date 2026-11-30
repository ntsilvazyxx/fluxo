import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { createImageController } from './image.controller.js';
import { taskImagesSchema, uploadImageSchema, imageIdSchema, deleteImageSchema } from './image.schemas.js';
import { createImageService } from './image.service.js';
import { inspectImageFile } from './image.validation.js';

const build = ({ prisma, taskFiles }) => createImageController({ service: createImageService({ prisma, taskFiles }) });

export const createTaskImageRouter = (dependencies) => {
  const router = Router();
  const controller = build(dependencies);
  router.use(authenticate(dependencies));
  router.get('/:id/images', validate(taskImagesSchema), asyncHandler(controller.list));
  router.post('/:id/images', dependencies.receiveTaskFile({
    field: 'image', maxBytes: dependencies.config.taskFileImageMaxBytes, fields: 1,
    inspector: inspectImageFile, schema: uploadImageSchema,
  }, controller.upload));
  return router;
};

export const createImageRouter = (dependencies) => {
  const router = Router();
  const controller = build(dependencies);
  router.use(authenticate(dependencies));
  router.get('/:id/content', validate(imageIdSchema), asyncHandler(controller.content));
  router.delete('/:id', validate(deleteImageSchema), asyncHandler(controller.remove));
  return router;
};
