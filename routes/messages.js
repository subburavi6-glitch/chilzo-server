const express = require('express');
const Message = require('../models/Message');
const Contact = require('../models/Contact');
const auth = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validation');

const router = express.Router();

// Get messages with a specific user
router.get('/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { page = 1, limit = 50 } = req.query;
    
    const skip = (page - 1) * limit;

    // Check if users are contacts and not blocked
    const contact = await Contact.findOne({
      userId: req.user._id,
      contactId: userId,
      isBlocked: false
    });

    if (!contact) {
      return res.status(403).json({ error: 'Cannot access messages with this user' });
    }

    const messages = await Message.find({
      $or: [
        { senderId: req.user._id, receiverId: userId },
        { senderId: userId, receiverId: req.user._id }
      ]
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .populate('senderId', 'name avatar')
    .populate('receiverId', 'name avatar');

    // Mark messages as read
    await Message.updateMany(
      { 
        senderId: userId, 
        receiverId: req.user._id, 
        status: { $ne: 'read' } 
      },
      { status: 'read' }
    );

    const formattedMessages = messages.reverse().map(message => ({
      id: message._id,
      senderId: message.senderId._id,
      receiverId: message.receiverId._id,
      content: message.content,
      type: message.type,
      status: message.status,
      mediaUrl: message.mediaUrl,
      timestamp: message.createdAt.getTime(),
      senderName: message.senderId.name,
      senderAvatar: message.senderId.avatar
    }));

    res.json({
      messages: formattedMessages,
      page: parseInt(page),
      hasMore: messages.length === parseInt(limit)
    });
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Send message (REST endpoint - mainly for file uploads)
router.post('/send', auth, validate(schemas.sendMessage), async (req, res) => {
  try {
    const { receiverId, content, type, mediaUrl } = req.body;

    // Check if users are contacts and not blocked
    const contact = await Contact.findOne({
      userId: req.user._id,
      contactId: receiverId,
      isBlocked: false
    });

    if (!contact) {
      return res.status(403).json({ error: 'Cannot send message to this user' });
    }

    const message = new Message({
      senderId: req.user._id,
      receiverId,
      content,
      type,
      mediaUrl,
      status: 'sent'
    });

    await message.save();
    await message.populate('senderId', 'name avatar');

    const formattedMessage = {
      id: message._id,
      senderId: message.senderId._id,
      receiverId: message.receiverId,
      content: message.content,
      type: message.type,
      status: message.status,
      mediaUrl: message.mediaUrl,
      timestamp: message.createdAt.getTime(),
      senderName: message.senderId.name,
      senderAvatar: message.senderId.avatar
    };

    res.status(201).json({
      message: 'Message sent successfully',
      data: formattedMessage
    });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Mark messages as read
router.patch('/read', auth, async (req, res) => {
  try {
    const { messageIds } = req.body;

    if (!Array.isArray(messageIds)) {
      return res.status(400).json({ error: 'messageIds must be an array' });
    }

    await Message.updateMany(
      { 
        _id: { $in: messageIds },
        receiverId: req.user._id 
      },
      { status: 'read' }
    );

    res.json({ message: 'Messages marked as read' });
  } catch (error) {
    console.error('Mark messages read error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get unread message count
router.get('/unread/count', auth, async (req, res) => {
  try {
    const unreadCount = await Message.countDocuments({
      receiverId: req.user._id,
      status: { $ne: 'read' }
    });

    res.json({ unreadCount });
  } catch (error) {
    console.error('Get unread count error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;