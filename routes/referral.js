const express = require('express');
const User = require('../models/User');
const GemTransaction = require('../models/GemTransaction');
const auth = require('../middleware/auth');

const router = express.Router();

// Use referral code
router.post('/use', auth, async (req, res) => {
  try {
    const { code } = req.body;

    if (!code) {
      return res.status(400).json({ 
        success: false, 
        message: 'Referral code is required' 
      });
    }

    // Check if user already used a referral code
    const existingReferral = await GemTransaction.findOne({
      userId: req.user._id,
      source: 'referral',
      type: 'earned'
    });

    if (existingReferral) {
      return res.status(400).json({ 
        success: false, 
        message: 'You have already used a referral code' 
      });
    }

    // Find user with this referral code
    const referrer = await User.findOne({ referralCode: code.toUpperCase() });
    
    if (!referrer) {
      return res.status(400).json({ 
        success: false, 
        message: 'Invalid referral code' 
      });
    }

    if (referrer._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ 
        success: false, 
        message: 'You cannot use your own referral code' 
      });
    }

    // Give gems to both users
    const gemAmount = 2;

    // Create transactions
    const refereeTransaction = new GemTransaction({
      userId: req.user._id,
      type: 'earned',
      amount: gemAmount,
      source: 'referral',
      description: `Used referral code: ${code}`
    });

    const referrerTransaction = new GemTransaction({
      userId: referrer._id,
      type: 'earned',
      amount: gemAmount,
      source: 'referral',
      description: `Referral bonus from: ${req.user.name}`
    });

    await Promise.all([
      refereeTransaction.save(),
      referrerTransaction.save()
    ]);

    // Update gem balances
    await Promise.all([
      User.findByIdAndUpdate(req.user._id, { $inc: { gemBalance: gemAmount } }),
      User.findByIdAndUpdate(referrer._id, { $inc: { gemBalance: gemAmount } })
    ]);

    res.json({
      success: true,
      message: 'Referral code applied successfully!',
      gemsEarned: gemAmount
    });
  } catch (error) {
    console.error('Use referral code error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// Get referral stats
router.get('/stats', auth, async (req, res) => {
  try {
    const referralTransactions = await GemTransaction.find({
      userId: req.user._id,
      source: 'referral',
      type: 'earned'
    });

    const totalReferred = referralTransactions.filter(t => 
      t.description && t.description.includes('Referral bonus from:')
    ).length;

    const totalEarned = referralTransactions.reduce((sum, t) => sum + t.amount, 0);

    res.json({
      success: true,
      stats: {
        totalReferred,
        totalEarned,
        referralCode: req.user.referralCode
      }
    });
  } catch (error) {
    console.error('Get referral stats error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

module.exports = router;