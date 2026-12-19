const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Booking = require('../models/Booking');
const Vehicle = require('../models/Vehicle');
const DayCharge = require('../models/DayCharge');
const { protect, adminOnly } = require('../middleware/authMiddleware');
const { sendCancellationNotification, completePastConfirmedBookings } = require('../controllers/bookingController');
const mailer = require('../utils/mailer');

router.use(protect);
router.use(adminOnly);

router.get('/dashboard', async (req, res) => {
  try {
    await completePastConfirmedBookings();
    const [users, bookings, vehicles, dayCharges, totalUsers, totalBookings, pendingBookings, confirmedBookings, completedBookings, cancelledBookings] = await Promise.all([
      User.find().select('-password').sort({ createdAt: -1 }),
      Booking.find().sort({ createdAt: -1 }).limit(50),
      Vehicle.find().sort({ costPerKm: 1 }),
      DayCharge.find().sort({ days: 1 }),
      User.countDocuments(),
      Booking.countDocuments(),
      Booking.countDocuments({ status: 'Pending' }),
      Booking.countDocuments({ status: 'Confirmed' }),
      Booking.countDocuments({ status: 'Completed' }),
      Booking.countDocuments({ status: 'Cancelled' }),
    ]);

    const summary = {
      totalUsers,
      totalBookings,
      pendingBookings,
      confirmedBookings,
      completedBookings,
      cancelledBookings,
      activeVehicles: vehicles.length,
    };

    res.json({
      success: true,
      summary,
      users,
      bookings,
      vehicles,
      dayCharges,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/users', async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.json({ success: true, users });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/users/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
    if (user.role === 'admin' || String(user._id) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Administrator accounts cannot be deleted here.' });
    }
    // Notify the user by email that their account was deleted by an admin
    try {
      if (user.email) {
        await mailer.sendEmail({
          to: user.email,
          subject: 'Your account has been deleted',
          text: `Hello ${user.name || ''},\n\nYour account has been deleted by an administrator. If you believe this is a mistake, please contact support.`,
          html: `<div style="font-family: Arial, sans-serif; padding:12px;"><h3>Your account was deleted</h3><p>Hello ${user.name || ''},</p><p>Your account has been deleted by an administrator. If you believe this is a mistake, please contact support.</p></div>`
        });
      }
    } catch (err) {
      console.log('Failed sending account deletion email:', err.message || err);
    }

    await User.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'User deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/bookings', async (req, res) => {
  try {
    await completePastConfirmedBookings();
    const bookings = await Booking.find().sort({ createdAt: -1 });
    res.json({ success: true, bookings });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/pricing/:vehicleId', async (req, res) => {
  try {
    const { costPerKm } = req.body;
    const value = Number(costPerKm);

    if (!Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ success: false, message: 'Price per kilometer must be a valid positive number.' });
    }

    let vehicle = await Vehicle.findById(req.params.vehicleId).catch(() => null);
    if (!vehicle) {
      vehicle = await Vehicle.findOne({ id: req.params.vehicleId });
    }
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    vehicle.costPerKm = value;
    await vehicle.save();

    res.json({ success: true, message: 'Vehicle price updated.', vehicle });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Day Charge Admin routes
router.get('/day-charges', async (req, res) => {
  try {
    const charges = await DayCharge.find().sort({ days: 1 });
    res.json({ success: true, dayCharges: charges });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/day-charges', async (req, res) => {
  try {
    const { days, charge, description } = req.body;
    const numDays = Number(days);
    const numCharge = Number(charge);
    if (!Number.isFinite(numDays) || numDays <= 0 || !Number.isFinite(numCharge) || numCharge < 0) {
      return res.status(400).json({ success: false, message: 'Days and charge must be valid positive numbers.' });
    }

    const nights = Math.max(0, numDays - 1);
    const desc = description || `${numDays} Day${numDays > 1 ? 's' : ''} / ${nights} Night${nights !== 1 ? 's' : ''}`;

    const newCharge = await DayCharge.create({
      days: numDays,
      nights,
      charge: numCharge,
      description: desc,
    });

    res.status(201).json({ success: true, message: 'Day charge added.', dayCharge: newCharge });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put('/day-charges/:id', async (req, res) => {
  try {
    const { charge, days, description } = req.body;
    const dayCharge = await DayCharge.findById(req.params.id);
    if (!dayCharge) {
      return res.status(404).json({ success: false, message: 'Day charge setting not found.' });
    }

    if (charge !== undefined) {
      const numCharge = Number(charge);
      if (!Number.isFinite(numCharge) || numCharge < 0) {
        return res.status(400).json({ success: false, message: 'Charge must be a valid non-negative number.' });
      }
      dayCharge.charge = numCharge;
    }

    if (days !== undefined) {
      const numDays = Number(days);
      if (Number.isFinite(numDays) && numDays > 0) {
        dayCharge.days = numDays;
        dayCharge.nights = Math.max(0, numDays - 1);
      }
    }

    if (description) {
      dayCharge.description = description;
    } else if (days !== undefined) {
      dayCharge.description = `${dayCharge.days} Day${dayCharge.days > 1 ? 's' : ''} / ${dayCharge.nights} Night${dayCharge.nights !== 1 ? 's' : ''}`;
    }

    await dayCharge.save();
    res.json({ success: true, message: 'Day charge updated.', dayCharge });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.delete('/day-charges/:id', async (req, res) => {
  try {
    const dayCharge = await DayCharge.findByIdAndDelete(req.params.id);
    if (!dayCharge) {
      return res.status(404).json({ success: false, message: 'Day charge setting not found.' });
    }
    res.json({ success: true, message: 'Day charge deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/bookings/:id/cancel', async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (booking.travelDate < tomorrow) {
      if (booking.status === 'Confirmed' && booking.travelDate < today) {
        booking.status = 'Completed';
        await booking.save();
      }
      return res.status(400).json({ success: false, message: 'Bookings cannot be cancelled on or after the travel date.' });
    }
    if (!['Pending', 'Confirmed'].includes(booking.status)) {
      return res.status(400).json({ success: false, message: `A ${booking.status.toLowerCase()} booking cannot be cancelled.` });
    }
    booking.status = 'Cancelled';
    await booking.save();
    await sendCancellationNotification(booking);
    res.json({ success: true, message: 'Booking cancelled by admin. A cancellation notice with details has been sent to the customer.', booking });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.post('/seed-admin', async (req, res) => {
  try {
    const { email = (process.env.ADMIN_EMAIL || 'admin@tours.com').toLowerCase(), password = process.env.ADMIN_PASSWORD || 'Admin@123' } = req.body || {};
    const existing = await User.findOne({ role: 'admin' });
    if (existing) {
      return res.status(200).json({ success: true, message: 'Admin already exists.', user: existing });
    }

    const admin = await User.create({
      name: 'System Admin',
      email,
      password: await bcrypt.hash(password, 12),
      phone: '9999999999',
      role: 'admin',
      isVerified: true,
    });

    res.status(201).json({ success: true, message: 'Admin account created.', user: admin });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
