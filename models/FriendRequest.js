const mongoose = require('mongoose');

const friendRequestSchema = new mongoose.Schema({
  senderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  receiverId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'declined'],
    default: 'pending'
  },
  fromStrangerChat: {
    type: Boolean,
    default: false
  },
  message: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

// Compound index to prevent duplicate requests
friendRequestSchema.index({ senderId: 1, receiverId: 1 }, { unique: true });
friendRequestSchema.index({ receiverId: 1, status: 1 });

module.exports = mongoose.model('FriendRequest', friendRequestSchema);