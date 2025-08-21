const express = require('express');
const CallLog = require('../models/CallLog');
const Contact = require('../models/Contact');
const auth = require('../middleware/auth');
const { AccessToken } = require('livekit-server-sdk');

const router = express.Router();

// Generate LiveKit access token
router.post('/livekit-token', auth, async (req, res) => {
  try {
    const { roomName, participantName, participantId } = req.body;

    if (!roomName || !participantName) {
      return res.status(400).json({ error: 'Room name and participant name are required' });
    }

    const livekitHost = process.env.LIVEKIT_URL || 'ws://localhost:7880';
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!apiKey || !apiSecret) {
      return res.status(500).json({ error: 'LiveKit credentials not configured' });
    }

    const at = new AccessToken(apiKey, apiSecret, {
      identity: participantId || participantName,
      name: participantName,
    });

    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();

    res.json({
      token,
      url: livekitHost,
      roomName,
      participantName,
    });
  } catch (error) {
    console.error('Generate LiveKit token error:', error);
    res.status(500).json({ error: 'Failed to generate access token' });
  }
});

// Get call history
router.get('/history', auth, async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const skip = (page - 1) * limit;

    const callLogs = await CallLog.find({
      $or: [
        { callerId: req.user._id },
        { receiverId: req.user._id }
      ]
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .populate('callerId', 'name avatar')
    .populate('receiverId', 'name avatar');

    const formattedLogs = callLogs.map(log => {
      const isIncoming = log.receiverId._id.toString() === req.user._id.toString();
      const otherUser = isIncoming ? log.callerId : log.receiverId;

      return {
        id: log._id,
        callerId: log.callerId._id,
        receiverId: log.receiverId._id,
        type: log.type,
        status: log.status,
        duration: log.duration,
        timestamp: log.createdAt.getTime(),
        isIncoming,
        contactName: otherUser.name,
        contactAvatar: otherUser.avatar,
        startedAt: log.startedAt,
        endedAt: log.endedAt
      };
    });

    res.json({
      callLogs: formattedLogs,
      page: parseInt(page),
      hasMore: callLogs.length === parseInt(limit)
    });
  } catch (error) {
    console.error('Get call history error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Log call
router.post('/log', auth, async (req, res) => {
  try {
    const { receiverId, type, status, duration, startedAt, endedAt } = req.body;

    // Check if users are contacts
    const contact = await Contact.findOne({
      userId: req.user._id,
      contactId: receiverId,
      isBlocked: false
    });

    if (!contact) {
      return res.status(403).json({ error: 'Cannot log call with this user' });
    }

    const callLog = new CallLog({
      callerId: req.user._id,
      receiverId,
      type,
      status,
      duration: duration || 0,
      startedAt: startedAt ? new Date(startedAt) : new Date(),
      endedAt: endedAt ? new Date(endedAt) : null
    });

    await callLog.save();

    res.status(201).json({
      message: 'Call logged successfully',
      callLog: {
        id: callLog._id,
        type: callLog.type,
        status: callLog.status,
        duration: callLog.duration,
        timestamp: callLog.createdAt.getTime()
      }
    });
  } catch (error) {
    console.error('Log call error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get call statistics
router.get('/stats', auth, async (req, res) => {
  try {
    const stats = await CallLog.aggregate([
      {
        $match: {
          $or: [
            { callerId: req.user._id },
            { receiverId: req.user._id }
          ]
        }
      },
      {
        $group: {
          _id: null,
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: '$duration' },
          missedCalls: {
            $sum: {
              $cond: [{ $eq: ['$status', 'missed'] }, 1, 0]
            }
          },
          answeredCalls: {
            $sum: {
              $cond: [{ $eq: ['$status', 'answered'] }, 1, 0]
            }
          },
          videoCalls: {
            $sum: {
              $cond: [{ $eq: ['$type', 'video'] }, 1, 0]
            }
          },
          audioCalls: {
            $sum: {
              $cond: [{ $eq: ['$type', 'audio'] }, 1, 0]
            }
          }
        }
      }
    ]);

    const result = stats[0] || {
      totalCalls: 0,
      totalDuration: 0,
      missedCalls: 0,
      answeredCalls: 0,
      videoCalls: 0,
      audioCalls: 0
    };

    res.json({ stats: result });
  } catch (error) {
    console.error('Get call stats error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;