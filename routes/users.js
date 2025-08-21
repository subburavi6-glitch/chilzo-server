const express = require('express');
const User = require('../models/User');
const Contact = require('../models/Contact');
const auth = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validation');

const router = express.Router();

// Update profile
router.put('/profile', auth, validate(schemas.updateProfile), async (req, res) => {
  try {
    const { name, phone, avatar } = req.body;
    
    const updateData = {};
    if (name) updateData.name = name;
    if (phone) updateData.phone = phone;
    if (avatar) updateData.avatar = avatar;

    const user = await User.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true }
    ).select('-password -refreshTokens');

    res.json({
      message: 'Profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar,
        gemBalance: user.gemBalance
      }
    });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});
function normalizePhoneNumber(phone) {
  const digitsOnly = phone.replace(/\D/g, ''); // Remove non-digit characters
  if (digitsOnly.length > 10 && digitsOnly.startsWith('91')) {
    return digitsOnly.slice(2); // Remove leading '91'
  }
  return digitsOnly;
}

// Sync contacts
router.post('/contacts/sync', auth, async (req, res) => {
  try {
    const { contacts } = req.body;
    
    if (!Array.isArray(contacts)) {
      return res.status(400).json({ error: 'Contacts must be an array' });
    }

    const matchedContacts = [];
  
    for (const contact of contacts) {
      if (contact.phone || contact.email) {
        const query = {};
        if (contact.phone) query.phone = normalizePhoneNumber(contact.phone);
        // if (contact.email) query.email = contact.email;
        
        const user = await User.findOne(query).select('_id name phone email avatar isOnline lastSeen');
        if(normalizePhoneNumber(contact.phone)=="9494342112"){
           console.log("mynumber",req.user,user,normalizePhoneNumber(contact.phone))
        }
        if (user && user._id.toString() !== req.user._id.toString()) {
          // Check if contact already exists
          const existingContact = await Contact.findOne({
            userId: req.user._id,
            contactId: user._id
          });

          if (!existingContact) {
            // Add new contact
            const newContact = new Contact({
              userId: req.user._id,
              contactId: user._id,
              name: contact.name || user.name,
              phone: contact.phone
            });
            await newContact.save();
          }

          matchedContacts.push({
            id: user._id,
            name: contact.name || user.name,
            phone: user.phone,
            email: user.email,
            avatar: user.avatar,
            isOnline: user.isOnline,
            lastSeen: user.lastSeen
          });
        }
      }
    }

    res.json({
      message: 'Contacts synced successfully',
      matchedContacts,
      count: matchedContacts.length
    });
  } catch (error) {
    console.error('Contact sync error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get contacts
router.get('/contacts', auth, async (req, res) => {
  try {
    const contacts = await Contact.find({ 
      userId: req.user._id,
      isBlocked: false 
    })
    .populate('contactId', 'name phone email avatar isOnline lastSeen')
    .sort({ name: 1 });

    const contactList = contacts.map(contact => ({
      id: contact.contactId._id,
      name: contact.name,
      phone: contact.phone,
      email: contact.contactId.email,
      avatar: contact.contactId.avatar,
      isOnline: contact.contactId.isOnline,
      lastSeen: contact.contactId.lastSeen,
      addedAt: contact.addedAt
    }));

    res.json({ contacts: contactList });
  } catch (error) {
    console.error('Get contacts error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Block user
router.post('/block/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;

    if (userId === req.user._id.toString()) {
      return res.status(400).json({ error: 'Cannot block yourself' });
    }

    // Update contact to blocked
    await Contact.findOneAndUpdate(
      { userId: req.user._id, contactId: userId },
      { isBlocked: true },
      { upsert: true }
    );

    res.json({ message: 'User blocked successfully' });
  } catch (error) {
    console.error('Block user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Unblock user
router.post('/unblock/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;

    await Contact.findOneAndUpdate(
      { userId: req.user._id, contactId: userId },
      { isBlocked: false }
    );

    res.json({ message: 'User unblocked successfully' });
  } catch (error) {
    console.error('Unblock user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get blocked users
router.get('/blocked', auth, async (req, res) => {
  try {
    const blockedContacts = await Contact.find({ 
      userId: req.user._id,
      isBlocked: true 
    })
    .populate('contactId', 'name phone email avatar')
    .sort({ name: 1 });

    const blockedList = blockedContacts.map(contact => ({
      id: contact.contactId._id,
      name: contact.name,
      phone: contact.phone,
      email: contact.contactId.email,
      avatar: contact.contactId.avatar,
      blockedAt: contact.updatedAt
    }));

    res.json({ blockedUsers: blockedList });
  } catch (error) {
    console.error('Get blocked users error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;