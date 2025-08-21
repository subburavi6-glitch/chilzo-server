const mongoose = require('mongoose');

const statusSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  content: {
    type: String,
    default: null
  },
  mediaUrl: {
    type: String,
    default: null
  },
  type: {
    type: String,
    enum: ['text', 'image', 'video'],
    required: true
  },
  backgroundColor: {
    type: String,
    default: '#25D366'
  },
  textColor: {
    type: String,
    default: '#ffffff'
  },
  viewCount: {
    type: Number,
    default: 0
  },
  viewers: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    viewedAt: {
      type: Date,
      default: Date.now
    }
  }],
  expiresAt: {
    type: Date,
    required: true,
    index: { expireAfterSeconds: 0 }
  }
}, {
  timestamps: true
});

// Indexes
statusSchema.index({ userId: 1, createdAt: -1 });
statusSchema.index({ expiresAt: 1 });

module.exports = mongoose.model('Status', statusSchema);