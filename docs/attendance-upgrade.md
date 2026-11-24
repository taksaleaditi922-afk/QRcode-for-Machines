# Attendance audit and implementation plan

The application uses React, custom CSS and Lucide, not MUI. Preserve existing panels, buttons, layouts and navigation. Existing unrelated working-tree changes must remain intact.

| Existing functionality | Current implementation | Required enhancement |
|---|---|---|
| Punch in | None | Daily server-timed punch in |
| Punch out | EngineerAttendanceRecord, unique engineer/date, selfie; routes.js | Extend this collection for both staff roles; retain legacy endpoint and images |
| GPS | Installation/serviceReport.location and reusable captureLocation | Separate daily punch coordinates and optional geofence |
| Photos | /uploads, installation photos, engineer punchOutPhoto | Reuse uploads for daily selfies; preserve historical photos |
| Working hours | None | Central calculations with policy snapshots and overnight shifts |
| Calendar | Engineer list, last 100 punch-outs | Monthly day calendar and summary |
| Breaks | None | Multiple embedded intervals with atomic state transitions |
| Shifts | None | Shift configuration and staff/department assignments |
| Leave | None | Types, quotas, requests, approvals, holiday calendar |
| Corrections | None | Requests, admin editing, embedded immutable audit events |
| Approvals | None for attendance | Admin-only leave and correction decisions |
| Reports | Paginated engineer photo cards | Filtered daily/monthly staff register, CSV/XLSX |
| Settings | None | Validated policy and office coordinates |

Admin: client/src/AdminAttendance.jsx. Engineer: client/src/EngineerAttendance.jsx through FieldPortal. No salesperson attendance page exists; add /sales/attendance within the same FieldPortal and navigation. Auth uses middleware.authenticate and current database roles; engineers and sales users retain their existing IDs. Installation/job attendance in Installation/serviceReport is independent and must never create a daily punch.

Implementation phases: (1) extend EngineerAttendanceRecord without migrating/deleting existing rows; introduce necessary policy/shift/request collections; (2) centralized calculations and authenticated attendance API; (3) reusable employee attendance controls plus admin tabs using existing CSS; (4) domain and in-memory database API tests, existing regression suite and production build.

Legacy punch-out-only rows remain identifiable by missing punchInAt; their duration is unknown, not zero. Daily attendance uses the existing `engineer` key for both Engineer and sales User IDs, with employeeRole discriminating the relationship. This preserves the existing unique index. No automatic migration or production data writes are performed.

## Integrated functionality

Employee pages now provide daily punch in/out, current status and live elapsed/net hours, shift details, multiple breaks, monthly calendar/history, hours and compliance indicators, location/photo details, annual leave balances, leave applications, regularisation and decision history. Engineers retain their original punch-out photo history and all existing installation/service workflows. Sales attendance is available at `/sales/attendance` in the existing field shell.

Admin attendance retains the original heading area. The separate legacy photograph cards were removed at the user’s request; photos remain available in day details. New internal sections provide daily/monthly/employee reports, all requested filters, summary metrics, details/photo/location/audit views, manual marking and edits with mandatory reasons, leave/correction approvals, shifts and assignments, leave types, holidays and policy settings. CSV and Excel exports use the current filters, with spreadsheet formula protection.

## Files changed by this upgrade

| Area | Files |
|---|---|
| Schema extension | `server/src/models.js`, `server/src/attendance-fields.js` |
| Supporting models | `server/src/attendance-models.js` |
| Calculations and validation | `server/src/attendance-domain.js` |
| APIs and mounting | `server/src/attendance-routes.js`, `server/src/index.js`, `server/src/routes.js` (legacy admin media filter only) |
| Shared UI | `client/src/AttendanceControls.jsx`, `client/src/AttendanceCalendar.jsx`, `client/src/attendance-controls.css` |
| Existing page integration | `client/src/AdminAttendance.jsx`, `client/src/EngineerAttendance.jsx`, `client/src/FieldPortal.jsx` |
| Sales route/navigation | `client/src/App.jsx`, `client/src/FieldAppShell.jsx` |
| Verification | `server/test/attendance.test.js`, `server/test/attendance-api.test.js`, `server/test/attendance-browser.mjs` |

Existing unrelated working-tree edits in several of these files and in other customer/sales modules were retained.

## API reference

All new routes are mounted under `/api/attendance`, authenticated with the existing middleware. Admin-only writes use the current database role, not client-supplied roles. Staff reads are scoped to their own user ID.

| Method | Path | Purpose |
|---|---|---|
| GET | `/context` | Settings, assigned shift, active workday, requests, balances; employee options for admin |
| GET | `/records` | Date range, employee, role, department, branch, status and report filters; `format=csv` or `xlsx` for admin exports |
| GET | `/requests?page=1` | Own/admin request history, 100 per page |
| POST | `/punch/in`, `/punch/out` | Authoritative server timestamps with configured GPS/selfie requirements |
| POST | `/punch/break-start`, `/punch/break-end` | Atomic break transitions |
| POST | `/requests` | Employee leave or correction application |
| POST | `/requests/:id/decision` | Admin approval/rejection with remarks |
| POST | `/manual` | Admin marking/correction with audit reason |
| PUT | `/settings` | Validated attendance policy |
| PUT | `/shifts/new`, `/shifts/:id` | Create/edit shifts and assignments |
| PUT | `/profiles/:id` | Assign staff department, branch and explicit shift |
| POST | `/leave-types` | Configure paid/unpaid leave and annual allowance |
| PUT / DELETE | `/holidays/:day` | Configure holiday calendar |

The original `/api/engineer/attendance`, `/api/engineer/attendance/punch-out` and `/api/admin/engineer-attendance` endpoints remain available. The legacy admin media endpoint now excludes sales rows and rows without punch-out photos so its existing cards remain safe.

## Database and operational notes

- Reuses `EngineerAttendanceRecord`; retains its unique `{ engineer, dateKey }` index and adds `{ dateKey, employeeRole }`. No duplicate employee collection or data migration.
- Breaks and before/after audit events are embedded in daily attendance so each change saves atomically with its audit event. Optimistic document versions detect conflicting saves. Request IDs make correction application safe to retry after a process interruption.
- Necessary additional collections: AttendancePolicy, AttendanceShift, AttendanceProfile (metadata only, linked to existing IDs), AttendanceLeaveType, AttendanceRequest, AttendanceHoliday and AttendanceMutationLock.
- Mutations use a renewable MongoDB lease to serialize leave quota checks, approvals and punches on standalone MongoDB as well as replica sets. Contending mutations receive 409 and can be retried. This deliberately favours consistency for the existing small-team application; high-volume deployments should replace the global lease with employee-scoped transactional processing.
- No production database was accessed during implementation or tests. Configure leave types, shifts, department/branch assignments, office location and requirements in the existing admin attendance page after deployment.

## Policy semantics and limits

- Company attendance dates and form times use IST. Normal punches ignore client timestamps. A workday remains attached to its punch-in date across midnight. Open workdays older than 36 hours require regularisation rather than an invented punch-out time.
- Grace is deducted from late duration. Break policies choose paid/unpaid time and flag excessive breaks. Overtime begins after configured net minutes. Policy and shift snapshots preserve already-punched workday calculations when settings change.
- Approved leave and holidays/weekly offs appear in the calendar/register. Automatic absence is derived after the assigned shift ends, without writing large batches of synthetic records or requiring a scheduler. Unrecorded historical days use current assignments/settings; existing punched days use snapshots.
- Leave balances use calendar days in a calendar year, including holidays/weekly offs, with no carry-forward, accrual or payroll integration. Requests cannot span calendar years. Paid/unpaid types both have explicit annual allowances. Approval rejects workdays with actual punch-ins during the requested leave.
- Legacy punch-out-only rows retain their pictures and timestamps but cannot yield valid working hours until corrected. They are labelled `legacy` rather than silently treated as a full day.
- GPS and selfies are captured evidence. Browser coordinates can be spoofed; no face recognition, biometric identity verification, liveness detection or GPS anti-spoofing is claimed.
- Reports support up to 366 days and 20,000 employee-day rows; narrow filters for larger teams. Request history is paginated. External map links use the saved coordinates.
- Existing pending-installation authentication restrictions remain in force. No theme, sidebar, dashboard or installation module was replaced; no new UI framework or dependency was installed.

## Verification results

- Production Vite build: passed.
- Attendance domain/API tests: 9 passed, including server timing, concurrent duplicate punches, breaks, legacy media, own-only access, approval permissions, correction audit, invalid timelines, leave quotas, holidays, shift assignment, geofence and policy snapshots.
- Headless Chrome smoke checks: engineer, salesperson and admin at 360px and 1440px; rendering, tab navigation, dialog dismissal, nested-form checks, employee punch submission and page overflow passed. Screenshots are in `.logs/attendance-browser/`.
- Existing complete Node regression run: 45/46 passed. The sole failure is `server/test/nearby.test.js:77`, which expects engineer reverse-geocoding to return 403. A pre-existing edit to `server/src/field-routes.js` allows engineers and returns 200. Attendance does not alter that route or its test; this mismatch was left intact.

## Calendar and employee location follow-up

Attendance now opens as a chronological Sunday–Saturday calendar with a month selector and an employee selector for admin. Present/working days are green, absent days red, half days yellow, leave purple, and weekly offs/holidays grey. Future unrecorded days are neutral. The large day cards and scrolling table were removed. Monthly counts and a colour legend accompany the calendar. Selecting a date opens punch-in/out times, both selfies, named locations/map links, hours and notes. Admin can choose a status or edit timings/add notes through the existing audited correction form. Employees see their own details read-only. Reports remain available in a collapsed section.

In Admin Attendance → Shifts & assignments → Employee department, branch & shift, select an employee and enable **Employee punch location**. Set a location name/address, latitude, longitude and radius, or capture the admin device’s current coordinates while on site. Save assignment. This extends the existing profile document, without creating another collection.

The server requires a selfie and GPS within that employee’s assigned radius for both normal punch in and punch out, regardless of the general company GPS/selfie toggles. Location changes apply to an already-open workday at punch out. Individual punch locations retain the server-selected site name so historic evidence stays meaningful when assignments change. The legacy engineer punch-out endpoint cannot bypass an enabled employee restriction. Non-restricted staff retain the company policy. Normal timestamps remain server-authoritative; no artificial punches or production-data migration were performed.

Expanded isolated API tests cover per-employee assignment validation, role restrictions, missing GPS, outside-geofence attempts, missing selfies, valid punches and legacy-endpoint bypass prevention. Browser checks cover calendar day/weekday counts, removal of the table, month changes, opening the selfie timeline, dialog dismissal, responsive overflow and staff punch submission.

## Always-on GPS and compact layout follow-up

Every normal punch in/out now requires and saves current GPS coordinates for engineers and salespeople, including staff with no assigned site and even if the older company gpsRequired setting is false. Without an admin geofence, coordinates are recorded from any location. Assigned employee/office geofences still restrict allowed locations. Permission denial prevents saving an unlocated punch and asks the employee to allow location access. The legacy engineer punch-out endpoint also requires and stores coordinates. Manual admin corrections remain separate from live GPS punches.

The calendar is capped at 420px instead of 760px, with 42px maximum day cells instead of 76px, smaller counts, tighter spacing, compact month controls and a smaller punch card. Existing colours, themes and application navigation remain unchanged.

## Camera-only selfie follow-up

The daily attendance file picker has been replaced with `client/src/CameraSelfie.jsx`, which uses the browser live front camera (`getUserMedia`) and captures a JPEG frame. Staff can capture, preview, retake or cancel; there is no gallery/file-upload control in attendance. Captured images continue through the existing compression/storage API. Camera tracks stop after capture, cancellation, leaving the page, hiding the tab or disabling the control. Pending camera permission requests are discarded safely if cancelled. Permission denial, unavailable cameras and insecure/non-supported browsers show actionable messages without an upload fallback. A successful punch clears its captured selfie, requiring a fresh capture for the next punch when selfies are required by policy.

Validation: production build and all 9 attendance tests passed. Six headless Chrome viewport/role checks passed with a synthetic camera, verifying permission-denial messaging, live capture, preview, stopped camera tracks, GPS plus captured-photo submission for both punch in/out, and absence of file pickers.

## Compact employee list and removal follow-up

Admin attendance now opens as a compact searchable employee list with a small month selector and present/absent totals. Calendars are hidden until the employee row is expanded. The separate large employee/month filter panel was removed from the admin landing view; employee self-service calendars remain available.

A discreet trash icon in attendance and Team members opens a compact keyboard-accessible confirmation. DELETE /api/attendance/employees/:role/:id is admin-only. It marks the existing Engineer/User inactive and records deletedAt, deletedBy and deletedByName, instead of removing historical records. Active lists and sign-in exclude removed employees, and their existing sessions are rejected. Self-deletion and removal of the final administrator are blocked. Attendance, photos, installations, jobs and financial history are preserved. No real employee was removed during implementation; all deletion tests use isolated/fixture data.
