const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const messageRoutes = require('./routes/messages');
const statusRoutes = require('./routes/status');
const callRoutes = require('./routes/calls');
const gemRoutes = require('./routes/gems');
const uploadRoutes = require('./routes/upload');
const referralRoutes = require('./routes/referral');

const socketAuth = require('./middleware/socketAuth');
const chatHandler = require('./sockets/chatHandler');
const strangerHandler = require('./sockets/strangerHandler');
const callHandler = require('./sockets/callHandler');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Security middleware
app.use(helmet());
app.use(cors());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 10000, // 15 minutes
  max: 15555500 // limit each IP to 100 requests per windowMs
});
app.use(limiter);

// Body parsing middleware
app.use(express.json({ limit: '1440mb' }));
app.use(express.urlencoded({ extended: true, limit: '140mb' }));
app.set('trust proxy', 1);
// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/socialchat', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => console.log('Connected to MongoDB'))
.catch(err => console.error('MongoDB connection error:', err));

// Routes
app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/messages', messageRoutes);
app.use('/status', statusRoutes);
app.use('/calls', callRoutes);
app.use('/gems', gemRoutes);
app.use('/upload', uploadRoutes);
app.use('/referral', referralRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Socket.IO middleware
io.use(socketAuth);

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log(`User connected: ${socket.userId}`);
  
  // Set user online
  socket.broadcast.emit('user_online', { userId: socket.userId });
  
  // Join user to their personal room
  socket.join(`user_${socket.userId}`);
  
  // Set up handlers
  chatHandler(socket, io);
  strangerHandler(socket, io);
  callHandler(socket, io);
  
  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.userId}`);
    socket.broadcast.emit('user_offline', { 
      userId: socket.userId,
      lastSeen: Date.now()
    });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});