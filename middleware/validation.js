const Joi = require('joi');

const validate = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ 
        error: error.details[0].message 
      });
    }
    next();
  };
};

const schemas = {
  register: Joi.object({
    name: Joi.string().min(2).max(50).required(),
    email: Joi.string().email().required(),
    password: Joi.string().min(6).required(),
    phone: Joi.string().optional()
  }),

  login: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required()
  }),

  sendMessage: Joi.object({
    receiverId: Joi.string().required(),
    content: Joi.string().required(),
    type: Joi.string().valid('text', 'image', 'video', 'audio', 'file').default('text')
  }),

  createStatus: Joi.object({
    content: Joi.string().optional(),
    mediaUrl: Joi.string().optional(),
    type: Joi.string().valid('text', 'image', 'video').required(),
    backgroundColor: Joi.string().optional(),
    textColor: Joi.string().optional()
  }),

  updateProfile: Joi.object({
    name: Joi.string().min(2).max(50).optional(),
    phone: Joi.string().optional(),
    avatar: Joi.string().optional()
  })
};

module.exports = { validate, schemas };