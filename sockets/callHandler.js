const CallLog = require('../models/CallLog');
const Contact = require('../models/Contact');
const User = require('../models/User');
const { sendCallNotification } = require('../utils/sendNotification');

module.exports = (socket, io) => {

 const userId = socket.user?._id; 
   socket.on('update_fcm_token', async (data) => {
    try {
      const { token } = data;

      if (!token) {
        throw new Error("No token provided");
      }

      // ✅ Update FCM token in the user's document
      await User.updateOne(
        { _id: userId },
        { $set: { fcmToken: token } }
      );

      console.log(`✅ Updated FCM token for user ${userId}: ${token}`);
      socket.emit('update_fcm_token_success', { message: 'FCM token updated' });
    } catch (error) {
      console.error('🔥 update_fcm_token error:', error);
      socket.emit('error', { message: 'Failed to update FCM token' });
    }
  });
  // Initiate call
socket.on("initiate_call", async (data) => {
  try {
    const { callId, receiverId, type } = data;

    // ✅ Check if users are contacts
    const contact = await Contact.findOne({
      userId: socket.userId,
      contactId: receiverId,
      isBlocked: false
    });

    if (!contact) {
      socket.emit("error", { message: "Cannot call this user" });
      return;
    }

    // ✅ Get receiver info (include fcmToken)
    const receiver = await User.findById(receiverId).select("name avatar fcmToken");
    if (!receiver) {
      socket.emit("error", { message: "User not found" });
      return;
    }

    // ✅ Check if receiver is online
    const receiverSockets = io.sockets.adapter.rooms.get(`user_${receiverId}`);

   
      // Send push notification
      await sendCallNotification(
        receiver.fcmToken,
        {
          callId,
          callerId: socket.userId,
          callerName: contact.name,
           roomName: `call_${callId}`
        },
        type
      );
 console.log("called")
      // Optionally notify caller
    //   socket.emit("call_failed", {
    //     callId,
    //     reason: "User offline, push notification sent"
    //   });

    //   return;
    // }

    // ✅ Create call log
    const callLog = new CallLog({
      callerId: socket.userId,
      receiverId,
      type,
      status: "missed", // default; will be updated if answered
      startedAt: new Date()
    });

    await callLog.save();

    // ✅ Join call room
    socket.join(`call_${callId}`);

    // ✅ Get caller info
    const caller = await User.findById(socket.userId).select("name avatar");

    // ✅ Notify receiver via socket
    io.to(`user_${receiverId}`).emit("incoming_call", {
      callId,
      callerId: socket.userId,
      callerName: caller.name,
      callerAvatar: caller.avatar,
      type,
      roomName: `call_${callId}`
    });

    // ✅ Call timeout
    setTimeout(async () => {
      const room = io.sockets.adapter.rooms.get(`call_${callId}`);
      if (room && room.size === 1) {
        // Not answered
        socket.emit("call_timeout", { callId });
        socket.leave(`call_${callId}`);

        await CallLog.findByIdAndUpdate(callLog._id, {
          status: "missed",
          endedAt: new Date()
        });

        socket.emit("call_ended", {
          callId,
          reason: "timeout",
          duration: 0
        });
      }
    }, 30000);

  } catch (error) {
    console.error("Initiate call error:", error);
    socket.emit("error", { message: "Failed to initiate call" });
  }
});

  // Accept call
  socket.on('accept_call', async (data) => {
    try {
      const { callId } = data;

      // Join call room
      socket.join(`call_${callId}`);

      // Update call log
      const callLog = await CallLog.findOne({
        receiverId: socket.userId,
        status: 'missed'
      }).sort({ createdAt: -1 });

      if (callLog) {
        callLog.status = 'answered';
        await callLog.save();
      }

      // Notify all participants in the call
      io.to(`call_${callId}`).emit('call_accepted', {
        callId,
        acceptedBy: socket.userId,
        roomName: `call_${callId}`
      });

    } catch (error) {
      console.error('Accept call error:', error);
      socket.emit('error', { message: 'Failed to accept call' });
    }
  });

  // Decline call
  socket.on('decline_call', async (data) => {
    try {
      const { callId } = data;

      // Update call log
      const callLog = await CallLog.findOne({
        receiverId: socket.userId,
        status: 'missed'
      }).sort({ createdAt: -1 });

      if (callLog) {
        callLog.status = 'declined';
        callLog.endedAt = new Date();
        await callLog.save();
      }

      // Notify caller
      io.to(`call_${callId}`).emit('call_declined', {
        callId,
        declinedBy: socket.userId
      });

      // Clean up call room
      const room = io.sockets.adapter.rooms.get(`call_${callId}`);
      if (room) {
        room.forEach(socketId => {
          const participantSocket = io.sockets.sockets.get(socketId);
          if (participantSocket) {
            participantSocket.leave(`call_${callId}`);
          }
        });
      }

    } catch (error) {
      console.error('Decline call error:', error);
      socket.emit('error', { message: 'Failed to decline call' });
    }
  });

  // End call
  socket.on('end_call', async (data) => {
    try {
      const { callId, duration = 0 } = data;

      // Leave call room
      socket.leave(`call_${callId}`);

      // Update call log
      const callLog = await CallLog.findOne({
        $or: [
          { callerId: socket.userId },
          { receiverId: socket.userId }
        ]
      }).sort({ createdAt: -1 });

      if (callLog && callLog.status === 'answered') {
        callLog.duration = duration;
        callLog.endedAt = new Date();
        await callLog.save();
      }

      // Notify other participants
      io.to(`call_${callId}`).emit('call_ended', {
        callId,
        endedBy: socket.userId,
        duration,
        callerId: callLog?.callerId,
        receiverId: callLog?.receiverId,
        type: callLog?.type,
        status: 'completed'
      });

      // Clean up call room
      const room = io.sockets.adapter.rooms.get(`call_${callId}`);
      if (room) {
        room.forEach(socketId => {
          const participantSocket = io.sockets.sockets.get(socketId);
          if (participantSocket) {
            participantSocket.leave(`call_${callId}`);
          }
        });
      }

    } catch (error) {
      console.error('End call error:', error);
      socket.emit('error', { message: 'Failed to end call' });
    }
  });

  // LiveKit signaling events
  socket.on('livekit_offer', (data) => {
    const { callId, offer, targetId } = data;
    io.to(`user_${targetId}`).emit('livekit_offer', {
      callId,
      offer,
      senderId: socket.userId
    });
  });

  socket.on('livekit_answer', (data) => {
    const { callId, answer, targetId } = data;
    io.to(`user_${targetId}`).emit('livekit_answer', {
      callId,
      answer,
      senderId: socket.userId
    });
  });

  socket.on('livekit_ice_candidate', (data) => {
    const { callId, candidate, targetId } = data;
    io.to(`user_${targetId}`).emit('livekit_ice_candidate', {
      callId,
      candidate,
      senderId: socket.userId
    });
  });

  // Handle call room events
  socket.on('join_call_room', (data) => {
    const { callId } = data;
    socket.join(`call_${callId}`);
    
    // Notify others in the room
    socket.to(`call_${callId}`).emit('participant_joined', {
      participantId: socket.userId,
      participantName: socket.user.name
    });
  });

  socket.on('leave_call_room', (data) => {
    const { callId } = data;
    socket.leave(`call_${callId}`);
    
    // Notify others in the room
    socket.to(`call_${callId}`).emit('participant_left', {
      participantId: socket.userId,
      participantName: socket.user.name
    });
  });
};