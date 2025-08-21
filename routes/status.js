const express = require('express');
const Status = require('../models/Status');
const Contact = require('../models/Contact');
const auth = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validation');

const router = express.Router();

// Create status
router.post('/upload', auth, validate(schemas.createStatus), async (req, res) => {
  try {
    const { content, mediaUrl, type, backgroundColor, textColor } = req.body;

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24 hours from now

    const status = new Status({
      userId: req.user._id,
      content,
      mediaUrl,
      type,
      backgroundColor: backgroundColor || '#25D366',
      textColor: textColor || '#ffffff',
      expiresAt
    });

    await status.save();
    await status.populate('userId', 'name avatar');

    const formattedStatus = {
      id: status._id,
      userId: status.userId._id,
      userName: status.userId.name,
      userAvatar: status.userId.avatar,
      content: status.content,
      mediaUrl: status.mediaUrl,
      type: status.type,
      backgroundColor: status.backgroundColor,
      textColor: status.textColor,
      viewCount: status.viewCount,
      timestamp: status.createdAt.getTime(),
      expiresAt: status.expiresAt.getTime()
    };

    res.status(201).json({
      message: 'Status uploaded successfully',
      status: formattedStatus
    });
  } catch (error) {
    console.error('Upload status error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get friends' statuses
router.get('/friends', auth, async (req, res) => {
  try {
    // Get user's contacts
    const contacts = await Contact.find({
      userId: req.user._id,
      isBlocked: false
    }).select('contactId');

    const contactIds = contacts.map(contact => contact.contactId);

    // Get active statuses from contacts
    const statuses = await Status.find({
      userId: { $in: contactIds },
      expiresAt: { $gt: new Date() }
    })
    .populate('userId', 'name avatar')
    .sort({ createdAt: -1 });

    const formattedStatuses = statuses.map(status => ({
      id: status._id,
      userId: status.userId._id,
      userName: status.userId.name,
      userAvatar: status.userId.avatar,
      content: status.content,
      mediaUrl: status.mediaUrl,
      type: status.type,
      backgroundColor: status.backgroundColor,
      textColor: status.textColor,
      viewCount: status.viewCount,
      timestamp: status.createdAt.getTime(),
      expiresAt: status.expiresAt.getTime(),
      hasViewed: status.viewers.some(viewer => viewer.userId.toString() === req.user._id.toString())
    }));

    res.json({ statuses: formattedStatuses });
  } catch (error) {
    console.error('Get friends statuses error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get own statuses
router.get('/my', auth, async (req, res) => {
  try {
    const statuses = await Status.find({
      userId: req.user._id,
      expiresAt: { $gt: new Date() }
    })
    .sort({ createdAt: -1 });

    const formattedStatuses = statuses.map(status => ({
      id: status._id,
      content: status.content,
      mediaUrl: status.mediaUrl,
      type: status.type,
      backgroundColor: status.backgroundColor,
      textColor: status.textColor,
      viewCount: status.viewCount,
      timestamp: status.createdAt.getTime(),
      expiresAt: status.expiresAt.getTime(),
      viewers: status.viewers.length
    }));

    res.json({ statuses: formattedStatuses });
  } catch (error) {
    console.error('Get my statuses error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// View status
router.post('/:statusId/view', auth, async (req, res) => {
  try {
    const { statusId } = req.params;

    const status = await Status.findById(statusId);
    if (!status) {
      return res.status(404).json({ error: 'Status not found' });
    }

    // Check if user is allowed to view this status
    if (status.userId.toString() !== req.user._id.toString()) {
      const contact = await Contact.findOne({
        userId: req.user._id,
        contactId: status.userId,
        isBlocked: false
      });

      if (!contact) {
        return res.status(403).json({ error: 'Cannot view this status' });
      }
    }

    // Add viewer if not already viewed
    const hasViewed = status.viewers.some(viewer => 
      viewer.userId.toString() === req.user._id.toString()
    );

    if (!hasViewed) {
      status.viewers.push({ userId: req.user._id });
      status.viewCount += 1;
      await status.save();
    }

    res.json({ message: 'Status viewed successfully' });
  } catch (error) {
    console.error('View status error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Delete status
router.delete('/:statusId', auth, async (req, res) => {
  try {
    const { statusId } = req.params;

    const status = await Status.findOneAndDelete({
      _id: statusId,
      userId: req.user._id
    });

    if (!status) {
      return res.status(404).json({ error: 'Status not found or unauthorized' });
    }

    res.json({ message: 'Status deleted successfully' });
  } catch (error) {
    console.error('Delete status error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;