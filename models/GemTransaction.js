const mongoose = require('mongoose');

const gemTransactionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  type: {
    type: String,
    enum: ['earned', 'spent'],
    required: true
  },
  amount: {
    type: Number,
    required: true,
    min: 1
  },
  source: {
    type: String,
    required: true,
    enum: [
      'signup_bonus',
      'rewarded_ad',
      'friend_request',
      'daily_bonus',
      'referral',
      'purchase'
    ]
  },
  description: {
    type: String,
    default: null
  },
  relatedId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null
  }
}, {
  timestamps: true
});

// Indexes
gemTransactionSchema.index({ userId: 1, createdAt: -1 });
gemTransactionSchema.index({ type: 1, source: 1 });

module.exports = mongoose.model('GemTransaction', gemTransactionSchema);