const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const GemTransaction = require('../models/GemTransaction');
const auth = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validation');

const router = express.Router();

// Store OTPs temporarily (in production, use Redis)
const otpStore = new Map();

// Generate tokens
const generateTokens = (userId) => {
  const token = jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const refreshToken = jwt.sign({ userId }, process.env.JWT_REFRESH_SECRET, { expiresIn: '7d' });
  return { token, refreshToken };
};

// Generate OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Send OTP
router.post('/send-otp', async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber || phoneNumber.length < 10) {
      return res.status(400).json({ 
        success: false, 
        message: 'Valid phone number is required' 
      });
    }

    const otp = generateOTP();
    
    // Store OTP with 5 minute expiry
    otpStore.set(phoneNumber, {
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0
    });

    // In production, send SMS via Twilio, AWS SNS, etc.
    console.log(`OTP for ${phoneNumber}: ${otp}`);

    res.json({
      success: true,
      message: 'OTP sent successfully'
    });
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to send OTP' 
    });
  }
});

// Verify OTP and login/register
router.post('/verify-otp', async (req, res) => {
  try {
    const { phoneNumber, otp } = req.body;

    if (!phoneNumber || !otp) {
      return res.status(400).json({ 
        success: false, 
        message: 'Phone number and OTP are required' 
      });
    }

    const storedOTP = otpStore.get(phoneNumber);
    
    if (!storedOTP) {
      return res.status(400).json({ 
        success: false, 
        message: 'OTP not found or expired' 
      });
    }

    if (Date.now() > storedOTP.expiresAt) {
      otpStore.delete(phoneNumber);
      return res.status(400).json({ 
        success: false, 
        message: 'OTP expired' 
      });
    }

    if (storedOTP.attempts >= 3) {
      otpStore.delete(phoneNumber);
      return res.status(400).json({ 
        success: false, 
        message: 'Too many attempts. Please request a new OTP' 
      });
    }

    if (storedOTP.otp !== otp) {
      storedOTP.attempts++;
      return res.status(400).json({ 
        success: false, 
        message: 'Invalid OTP' 
      });
    }

    // OTP verified, remove from store
    otpStore.delete(phoneNumber);

    // Check if user exists
    let user = await User.findOne({ phone: phoneNumber });
    
    if (!user) {
      // Create new user
      user = new User({
        name: `User${phoneNumber.slice(-4)}`,
        phone: phoneNumber,
        email: `${phoneNumber}@socialchat.app`, // Temporary email
        password: await bcrypt.hash(phoneNumber, 10), // Temporary password
        gemBalance: 10, // Welcome bonus
        referralCode: generateReferralCode(phoneNumber)
      });

      await user.save();

      // Create welcome gem transaction
      const gemTransaction = new GemTransaction({
        userId: user._id,
        type: 'earned',
        amount: 10,
        source: 'signup_bonus',
        description: 'Welcome bonus for new users'
      });
      await gemTransaction.save();
    }

    // Generate tokens
    const { token, refreshToken } = generateTokens(user._id);

    // Save refresh token
    user.refreshTokens.push({ token: refreshToken });
    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    // Return user data
    const userData = {
      id: user._id,
      name: user.name,
      phone: user.phone,
      email: user.email,
      avatar: user.avatar,
      gemBalance: user.gemBalance,
      referralCode: user.referralCode
    };

    res.json({
      success: true,
      message: 'Login successful',
      token,
      refreshToken,
      user: userData
    });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error during verification' 
    });
  }
});

// Generate referral code
const generateReferralCode = (phoneNumber) => {
  const suffix = phoneNumber.slice(-4);
  const prefix = 'SC';
  return `${prefix}${suffix}`;
};

// Register (legacy endpoint for email/password)
router.post('/register', validate(schemas.register), async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ 
      $or: [{ email }, { phone: phone || '' }] 
    });
    
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists with this email or phone' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const user = new User({
      name,
      email,
      password: hashedPassword,
      phone,
      gemBalance: 10, // Welcome bonus
      referralCode: generateReferralCode(phone || email)
    });

    await user.save();

    // Create welcome gem transaction
    const gemTransaction = new GemTransaction({
      userId: user._id,
      type: 'earned',
      amount: 10,
      source: 'signup_bonus',
      description: 'Welcome bonus for new users'
    });
    await gemTransaction.save();

    // Generate tokens
    const { token, refreshToken } = generateTokens(user._id);

    // Save refresh token
    user.refreshTokens.push({ token: refreshToken });
    await user.save();

    // Return user data without password
    const userData = {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar,
      gemBalance: user.gemBalance,
      referralCode: user.referralCode
    };

    res.status(201).json({
      message: 'User registered successfully',
      token,
      refreshToken,
      user: userData
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error during registration' });
  }
});

// Login (legacy endpoint for email/password)
router.post('/login', validate(schemas.login), async (req, res) => {
  try {
    const { email, password } = req.body;

    // Find user
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    // Check password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    // Generate tokens
    const { token, refreshToken } = generateTokens(user._id);

    // Save refresh token
    user.refreshTokens.push({ token: refreshToken });
    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    // Return user data without password
    const userData = {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar,
      gemBalance: user.gemBalance,
      referralCode: user.referralCode
    };

    res.json({
      message: 'Login successful',
      token,
      refreshToken,
      user: userData
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login' });
  }
});

// Refresh token
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token required' });
    }

    // Verify refresh token
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const user = await User.findById(decoded.userId);

    if (!user || !user.refreshTokens.some(rt => rt.token === refreshToken)) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    // Generate new tokens
    const { token, refreshToken: newRefreshToken } = generateTokens(user._id);

    // Remove old refresh token and add new one
    user.refreshTokens = user.refreshTokens.filter(rt => rt.token !== refreshToken);
    user.refreshTokens.push({ token: newRefreshToken });
    await user.save();

    // Return user data
    const userData = {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar,
      gemBalance: user.gemBalance,
      referralCode: user.referralCode
    };

    res.json({
      token,
      refreshToken: newRefreshToken,
      user: userData
    });
  } catch (error) {
    console.error('Token refresh error:', error);
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});

// Get current user
router.get('/me', auth, async (req, res) => {
  try {
    const userData = {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      phone: req.user.phone,
      avatar: req.user.avatar,
      gemBalance: req.user.gemBalance,
      referralCode: req.user.referralCode,
      isOnline: req.user.isOnline,
      lastSeen: req.user.lastSeen
    };

    res.json({ user: userData });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Logout
router.post('/logout', auth, async (req, res) => {
  try {
    const { refreshToken } = req.body;

    // Remove refresh token and set offline
    await User.findByIdAndUpdate(req.user._id, {
      $pull: { refreshTokens: { token: refreshToken } },
      isOnline: false,
      lastSeen: new Date()
    });

    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Server error during logout' });
  }
});

module.exports = router;