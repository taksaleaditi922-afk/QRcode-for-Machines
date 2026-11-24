import mongoose from 'mongoose';
export const attendanceFields = {
  employeeRole: { type: String, enum: ['engineer', 'sales'], default: 'engineer' },
  department: String, branch: String, punchInAt: Date,
  punchInPhoto: { filename: String, url: String },
  punchInLocation: { latitude: Number, longitude: Number, accuracy: Number, name: String },
  punchOutLocation: { latitude: Number, longitude: Number, accuracy: Number, name: String },
  shiftSnapshot: mongoose.Schema.Types.Mixed, policySnapshot: mongoose.Schema.Types.Mixed,
  breaks: [{ start: { type: Date, required: true }, end: Date }],
  overrideStatus: { type: String, enum: ['present', 'half-day', 'absent', 'leave', 'holiday', 'weekly-off'] },
  remarks: { type: String, maxlength: 2000 },
  audit: [{ actor: String, action: String, at: Date, before: mongoose.Schema.Types.Mixed, after: mongoose.Schema.Types.Mixed, remarks: String, requestId: String }]
};
