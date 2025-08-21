const StrangerSession = require('../models/StrangerSession');
const FriendRequest = require('../models/FriendRequest');
const Contact = require('../models/Contact');
const User = require('../models/User');
const GemTransaction = require('../models/GemTransaction');

module.exports = (socket, io) => {
  // Connect to stranger chat
  socket.on('stranger_connect', async (preferences = {}) => {
    try {
      // Check if user is already in a session
      const existingSession = await StrangerSession.findOne({
        userId: socket.userId,
        status: { $in: ['searching', 'matched'] }
      });

      if (existingSession) {
        socket.emit('error', { message: 'Already in a stranger session' });
        return;
      }

      // Create new session
      const session = new StrangerSession({
        userId: socket.userId,
        socketId: socket.id,
        preferences: {
          gender: preferences.gender || 'any'
        },
        status: 'searching'
      });

      await session.save();

      // Join stranger room
      socket.join('stranger_queue');

      // Try to find a match
      await findStrangerMatch(socket, io);

    } catch (error) {
      console.error('Stranger connect error:', error);
      socket.emit('error', { message: 'Failed to connect to stranger chat' });
    }
  });

  // Disconnect from stranger chat
  socket.on('stranger_disconnect', async () => {
    try {
      const session = await StrangerSession.findOne({
        userId: socket.userId,
        status: { $in: ['searching', 'matched'] }
      });

      if (session) {
        if (session.status === 'matched' && session.matchedWith) {
          // Notify matched stranger
          const matchedSession = await StrangerSession.findOne({
            userId: session.matchedWith,
            status: 'matched'
          });

          if (matchedSession) {
            io.to(matchedSession.socketId).emit('stranger_disconnected');
            matchedSession.status = 'disconnected';
            matchedSession.disconnectedAt = new Date();
            await matchedSession.save();
          }
        }

        session.status = 'disconnected';
        session.disconnectedAt = new Date();
        await session.save();
      }

      socket.leave('stranger_queue');
      socket.leave(`stranger_${socket.userId}`);

    } catch (error) {
      console.error('Stranger disconnect error:', error);
    }
  });

  // Send friend request
  socket.on('send_friend_request', async (data) => {
    try {
      const { strangerId } = data;

      // Check if user has enough gems
      const user = await User.findById(socket.userId);
      if (user.gemBalance < 5) {
        socket.emit('error', { message: 'Insufficient gems for friend request' });
        return;
      }

      // Check if already friends or request exists
      const existingContact = await Contact.findOne({
        userId: socket.userId,
        contactId: strangerId
      });

      const existingRequest = await FriendRequest.findOne({
        senderId: socket.userId,
        receiverId: strangerId,
        status: 'pending'
      });

      if (existingContact || existingRequest) {
        socket.emit('error', { message: 'Friend request already sent or already friends' });
        return;
      }

      // Deduct gems
      await User.findByIdAndUpdate(socket.userId, {
        $inc: { gemBalance: -5 }
      });

      // Create gem transaction
      const gemTransaction = new GemTransaction({
        userId: socket.userId,
        type: 'spent',
        amount: 5,
        source: 'friend_request',
        description: 'Friend request to stranger'
      });
      await gemTransaction.save();

      // Create friend request
      const friendRequest = new FriendRequest({
        senderId: socket.userId,
        receiverId: strangerId,
        fromStrangerChat: true,
        status: 'pending'
      });
      await friendRequest.save();

      // Get sender info
      const sender = await User.findById(socket.userId).select('name avatar');

      // Notify stranger
      const strangerSession = await StrangerSession.findOne({
        userId: strangerId,
        status: 'matched'
      });

      if (strangerSession) {
        io.to(strangerSession.socketId).emit('friend_request', {
          requestId: friendRequest._id,
          senderId: socket.userId,
          name: sender.name,
          avatar: sender.avatar,
          message: 'Wants to be your friend!'
        });
      }

      socket.emit('friend_request_sent', { 
        message: 'Friend request sent successfully',
        gemsSpent: 5,
        newBalance: user.gemBalance - 5
      });

    } catch (error) {
      console.error('Send friend request error:', error);
      socket.emit('error', { message: 'Failed to send friend request' });
    }
  });

  // Accept friend request
  socket.on('accept_friend_request', async (data) => {
    try {
      const { requestId } = data;

      const friendRequest = await FriendRequest.findById(requestId)
        .populate('senderId', 'name phone email avatar');

      if (!friendRequest || friendRequest.receiverId.toString() !== socket.userId) {
        socket.emit('error', { message: 'Invalid friend request' });
        return;
      }

      if (friendRequest.status !== 'pending') {
        socket.emit('error', { message: 'Friend request already processed' });
        return;
      }

      // Update request status
      friendRequest.status = 'accepted';
      await friendRequest.save();

      // Add to contacts (both ways)
      const contact1 = new Contact({
        userId: socket.userId,
        contactId: friendRequest.senderId._id,
        name: friendRequest.senderId.name,
        phone: friendRequest.senderId.phone
      });

      const contact2 = new Contact({
        userId: friendRequest.senderId._id,
        contactId: socket.userId,
        name: socket.user.name,
        phone: socket.user.phone
      });

      await Promise.all([contact1.save(), contact2.save()]);

      // Notify sender
      const senderSession = await StrangerSession.findOne({
        userId: friendRequest.senderId._id,
        status: 'matched'
      });

      if (senderSession) {
        io.to(senderSession.socketId).emit('friend_request_accepted', {
          message: 'Friend request accepted!',
          friendName: socket.user.name,
          friendId: socket.userId
        });
      }

      socket.emit('friend_added', {
        message: 'Friend added successfully!',
        friendName: friendRequest.senderId.name,
        friendId: friendRequest.senderId._id
      });

    } catch (error) {
      console.error('Accept friend request error:', error);
      socket.emit('error', { message: 'Failed to accept friend request' });
    }
  });

  // Handle stranger messages
  socket.on('stranger_message', async (data) => {
    try {
      const { content, type = 'text' } = data;

      const session = await StrangerSession.findOne({
        userId: socket.userId,
        status: 'matched'
      });

      if (!session || !session.matchedWith) {
        socket.emit('error', { message: 'Not connected to any stranger' });
        return;
      }

      const matchedSession = await StrangerSession.findOne({
        userId: session.matchedWith,
        status: 'matched'
      });

      if (!matchedSession) {
        socket.emit('error', { message: 'Stranger disconnected' });
        return;
      }

      const messageData = {
        id: `stranger_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        senderId: socket.userId,
        content,
        type,
        timestamp: Date.now(),
        isStrangerChat: true
      };

      // Send to matched stranger
      io.to(matchedSession.socketId).emit('stranger_message', messageData);

    } catch (error) {
      console.error('Stranger message error:', error);
      socket.emit('error', { message: 'Failed to send message' });
    }
  });
};

// Helper function to find stranger match
async function findStrangerMatch(socket, io) {
  try {
    const currentSession = await StrangerSession.findOne({
      userId: socket.userId,
      status: 'searching'
    });

    if (!currentSession) return;

    // Find available strangers with compatible preferences
    const availableSessions = await StrangerSession.find({
      userId: { $ne: socket.userId },
      status: 'searching',
      'preferences.gender': { 
        $in: [currentSession.preferences.gender, 'any'] 
      }
    }).limit(10);

    if (availableSessions.length === 0) {
      // No match found, user stays in queue
      socket.emit('stranger_searching', { message: 'Searching for strangers...' });
      return;
    }

    // Pick a random stranger
    const randomIndex = Math.floor(Math.random() * availableSessions.length);
    const matchedSession = availableSessions[randomIndex];

    // Update both sessions
    currentSession.status = 'matched';
    currentSession.matchedWith = matchedSession.userId;
    currentSession.connectedAt = new Date();

    matchedSession.status = 'matched';
    matchedSession.matchedWith = currentSession.userId;
    matchedSession.connectedAt = new Date();

    await Promise.all([currentSession.save(), matchedSession.save()]);

    // Create stranger rooms
    socket.join(`stranger_${socket.userId}`);
    io.sockets.sockets.get(matchedSession.socketId)?.join(`stranger_${matchedSession.userId}`);

    // Get user info for both
    const [currentUser, matchedUser] = await Promise.all([
      User.findById(socket.userId).select('name avatar'),
      User.findById(matchedSession.userId).select('name avatar')
    ]);

    // Notify both users
    socket.emit('stranger_matched', {
      stranger: {
        id: matchedUser._id,
        name: 'Anonymous', // Keep anonymous initially
        avatar: null
      }
    });

    io.to(matchedSession.socketId).emit('stranger_matched', {
      stranger: {
        id: currentUser._id,
        name: 'Anonymous', // Keep anonymous initially
        avatar: null
      }
    });

  } catch (error) {
    console.error('Find stranger match error:', error);
  }
}