import './admin-attendance.css';
import AttendanceControls from './AttendanceControls.jsx';

export default function AdminAttendance() {
  return <section className="admin-attendance">
    <div className="management-page-heading"><div><span className="eyebrow">FIELD TEAM</span><h1>Attendance</h1><p>Review work hours, shifts, leave requests and attendance photographs.</p></div></div>
    <AttendanceControls admin />
  </section>;
}
