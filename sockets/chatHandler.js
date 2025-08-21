const Message = require('../models/Message');
const Contact = require('../models/Contact');

module.exports = (socket, io) => {
  // Send message
  socket.on('send_message', async (data) => {
    try {
      const { receiverId, content, type = 'text', mediaUrl } = data;

      // Check if users are contacts and not blocked
      const contact = await Contact.findOne({
        userId: socket.userId,
        contactId: receiverId,
        isBlocked: false
      });

      if (!contact) {
        socket.emit('error', { message: 'Cannot send message to this user' });
        return;
      }

      // Create message
      const message = new Message({
        senderId: socket.userId,
        receiverId,
        content,
        type,
        mediaUrl,
        status: 'sent'
      });

      await message.save();
      await message.populate('senderId', 'name avatar');

      const messageData = {
        id: message._id,
        senderId: message.senderId._id,
        receiverId: message.receiverId,
        content: message.content,
        type: message.type,
        mediaUrl: message.mediaUrl,
        status: message.status,
        timestamp: message.createdAt.getTime(),
        senderName: message.senderId.name,
        senderAvatar: message.senderId.avatar
      };

      // Send to receiver
      io.to(`user_${receiverId}`).emit('message', messageData);

      // Confirm to sender
      socket.emit('message_sent', { messageId: message._id, status: 'sent' });

      // Update message status to delivered if receiver is online
      const receiverSockets = io.sockets.adapter.rooms.get(`user_${receiverId}`);
      if (receiverSockets && receiverSockets.size > 0) {
        message.status = 'delivered';
        await message.save();
        
        socket.emit('message_status', { 
          messageId: message._id, 
          status: 'delivered' 
        });
      }

    } catch (error) {
      console.error('Send message error:', error);
      socket.emit('error', { message: 'Failed to send message' });
    }
  });

  // Message delivered confirmation
  socket.on('message_delivered', async (data) => {
    try {
      const { messageId } = data;
      
      await Message.findByIdAndUpdate(messageId, { status: 'delivered' });
      
      const message = await Message.findById(messageId);
      if (message) {
        io.to(`user_${message.senderId}`).emit('message_status', {
          messageId,
          status: 'delivered'
        });
      }
    } catch (error) {
      console.error('Message delivered error:', error);
    }
  });

  // Message read confirmation
  socket.on('message_read', async (data) => {
    try {
      const { messageId } = data;
      
      await Message.findByIdAndUpdate(messageId, { status: 'read' });
      
      const message = await Message.findById(messageId);
      if (message) {
        io.to(`user_${message.senderId}`).emit('message_status', {
          messageId,
          status: 'read'
        });
      }
    } catch (error) {
      console.error('Message read error:', error);
    }
  });

  // Typing indicator
  socket.on('typing', (data) => {
    const { receiverId, isTyping } = data;
    
    io.to(`user_${receiverId}`).emit('typing', {
      senderId: socket.userId,
      senderName: socket.user.name,
      isTyping
    });
  });

  // Mark conversation as read
  socket.on('mark_conversation_read', async (data) => {
    try {
      const { senderId } = data;
      
      await Message.updateMany(
        { 
          senderId: senderId,
          receiverId: socket.userId,
          status: { $ne: 'read' }
        },
        { status: 'read' }
      );

      // Notify sender that messages were read
      io.to(`user_${senderId}`).emit('conversation_read', {
        readerId: socket.userId
      });

    } catch (error) {
      console.error('Mark conversation read error:', error);
    }
  });
};