const mongoose = require('mongoose');

const strangerSessionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  socketId: {
    type: String,
    required: true
  },
  preferences: {
    gender: {
      type: String,
      enum: ['male', 'female', 'any'],
      default: 'any'
    },
    ageRange: {
      min: { type: Number, default: 18 },
      max: { type: Number, default: 100 }
    }
  },
  matchedWith: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  status: {
    type: String,
    enum: ['searching', 'matched', 'disconnected'],
    default: 'searching'
  },
  connectedAt: {
    type: Date,
    default: null
  },
  disconnectedAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

// Indexes
strangerSessionSchema.index({ userId: 1, status: 1 });
strangerSessionSchema.index({ status: 1, createdAt: 1 });
strangerSessionSchema.index({ socketId: 1 });

module.exports = mongoose.model('StrangerSession', strangerSessionSchema);