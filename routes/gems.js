const express = require('express');
const GemTransaction = require('../models/GemTransaction');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();

// Get gem balance
router.get('/balance', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('gemBalance');
    res.json({ balance: user.gemBalance });
  } catch (error) {
    console.error('Get gem balance error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Earn gems
router.post('/earn', auth, async (req, res) => {
  try {
    const { source, amount, description } = req.body;

    if (!source || !amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid source or amount' });
    }

    // Validate source
    const validSources = ['rewarded_ad', 'daily_bonus', 'referral', 'signup_bonus'];
    if (!validSources.includes(source)) {
      return res.status(400).json({ error: 'Invalid gem source' });
    }

    // Create transaction
    const transaction = new GemTransaction({
      userId: req.user._id,
      type: 'earned',
      amount,
      source,
      description
    });

    await transaction.save();

    // Update user balance
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { gemBalance: amount }
    });

    const updatedUser = await User.findById(req.user._id).select('gemBalance');

    res.json({
      message: 'Gems earned successfully',
      transaction: {
        id: transaction._id,
        amount: transaction.amount,
        source: transaction.source,
        timestamp: transaction.createdAt.getTime()
      },
      newBalance: updatedUser.gemBalance
    });
  } catch (error) {
    console.error('Earn gems error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Spend gems
router.post('/spend', auth, async (req, res) => {
  try {
    const { purpose, amount, description } = req.body;

    if (!purpose || !amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid purpose or amount' });
    }

    // Check if user has enough gems
    const user = await User.findById(req.user._id).select('gemBalance');
    if (user.gemBalance < amount) {
      return res.status(400).json({ error: 'Insufficient gems' });
    }

    // Validate purpose
    const validPurposes = ['friend_request'];
    if (!validPurposes.includes(purpose)) {
      return res.status(400).json({ error: 'Invalid spending purpose' });
    }

    // Create transaction
    const transaction = new GemTransaction({
      userId: req.user._id,
      type: 'spent',
      amount,
      source: purpose,
      description
    });

    await transaction.save();

    // Update user balance
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { gemBalance: -amount }
    });

    const updatedUser = await User.findById(req.user._id).select('gemBalance');

    res.json({
      message: 'Gems spent successfully',
      transaction: {
        id: transaction._id,
        amount: transaction.amount,
        purpose: transaction.source,
        timestamp: transaction.createdAt.getTime()
      },
      newBalance: updatedUser.gemBalance
    });
  } catch (error) {
    console.error('Spend gems error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get gem transaction history
router.get('/history', auth, async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const skip = (page - 1) * limit;

    const transactions = await GemTransaction.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const formattedTransactions = transactions.map(transaction => ({
      id: transaction._id,
      type: transaction.type,
      amount: transaction.amount,
      source: transaction.source,
      description: transaction.description,
      timestamp: transaction.createdAt.getTime()
    }));

    res.json({
      transactions: formattedTransactions,
      page: parseInt(page),
      hasMore: transactions.length === parseInt(limit)
    });
  } catch (error) {
    console.error('Get gem history error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get gem statistics
router.get('/stats', auth, async (req, res) => {
  try {
    const stats = await GemTransaction.aggregate([
      { $match: { userId: req.user._id } },
      {
        $group: {
          _id: '$type',
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      }
    ]);

    const result = {
      totalEarned: 0,
      totalSpent: 0,
      earnedCount: 0,
      spentCount: 0
    };

    stats.forEach(stat => {
      if (stat._id === 'earned') {
        result.totalEarned = stat.total;
        result.earnedCount = stat.count;
      } else if (stat._id === 'spent') {
        result.totalSpent = stat.total;
        result.spentCount = stat.count;
      }
    });

    const user = await User.findById(req.user._id).select('gemBalance');
    result.currentBalance = user.gemBalance;

    res.json({ stats: result });
  } catch (error) {
    console.error('Get gem stats error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;