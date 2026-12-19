import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Shell from './components/Shell';
import { Loading, Toast } from './components/ui';
import PublicLayout from './pages/public/PublicLayout';
import Home from './pages/public/Home';
import Pricing from './pages/public/Pricing';
import Apply from './pages/public/Apply';
import ApplyStatus from './pages/public/ApplyStatus';
import Login from './pages/auth/Login';
import Join from './pages/auth/Join';
import CompanyLogin from './pages/auth/CompanyLogin';
import ForcePassword from './pages/auth/ForcePassword';
import { Forgot } from './pages/auth/Forgot';
import StudentHome from './pages/student/StudentHome';
import Advisor from './pages/student/Advisor';
import Instructors from './pages/student/Instructors';
import Appointments from './pages/student/Appointments';
import Messages from './pages/Messages';
import Reports from './pages/Reports';
import ReportForm from './pages/ReportForm';
import FacultyHome from './pages/faculty/FacultyHome';
import Schedule from './pages/faculty/Schedule';
import Hours from './pages/faculty/Hours';
import Queue from './pages/staff/Queue';
import Insights from './pages/staff/Insights';
import AdminHome from './pages/admin/AdminHome';
import People from './pages/admin/People';
import Courses from './pages/admin/Courses';
import Offices from './pages/admin/Offices';
import JoinCodes from './pages/admin/JoinCodes';
import Billing from './pages/admin/Billing';
import Settings, { Account, MySettings } from './pages/admin/Settings';
import SmsLog from './pages/admin/SmsLog';
import CompanyHome from './pages/company/CompanyHome';
import Applications from './pages/company/Applications';
import Institutions from './pages/company/Institutions';
import Payments from './pages/company/Payments';
import Team from './pages/company/Team';
import Accounts from './pages/office/Accounts';
import Holds from './pages/office/Holds';
import Notices from './pages/shared/Notices';
import Results from './pages/shared/Results';
import Registration from './pages/student/Registration';
import Registrar from './pages/office/Registrar';
import AccountCenter from './pages/student/AccountCenter';
import DegreeAudit from './pages/student/DegreeAudit';
import { HubList, HubCourse } from './pages/shared/Hub';
import { Attendance, Leaves, FamilyHome, SchoolToday } from './pages/k12/K12';
import { FinancialAccount, FeesOffice } from './pages/shared/Fees';
import { Privacy, Terms } from './pages/public/Legal';

function RoleRoutes({ role, uni }) {
  if (role === 'superadmin' || role === 'company') {
    return (
      <Route element={<Shell />}>
        <Route path="/" element={<CompanyHome />} />
        <Route path="/applications" element={<Applications />} />
        <Route path="/institutions" element={<Institutions />} />
        <Route path="/payments" element={<Payments />} />
        <Route path="/team" element={<Team />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    );
  }
  if (role === 'admin') {
    return (
      <Route element={<Shell />}>
        <Route path="/" element={<AdminHome />} />
        <Route path="/people" element={<People />} />
        <Route path="/courses" element={<Courses />} />
        <Route path="/join-codes" element={<JoinCodes />} />
        <Route path="/offices" element={<Offices />} />
        <Route path="/queue" element={<Queue />} />
        <Route path="/insights" element={<Insights />} />
        <Route path="/billing" element={<Billing />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/sms-log" element={<SmsLog />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/accounts" element={<Accounts />} />
        <Route path="/holds" element={<Holds />} />
        <Route path="/notices" element={<Notices />} />
        <Route path="/results" element={<Results />} />
        <Route path="/registrar" element={<Registrar />} />
        <Route path="/fees-office" element={<FeesOffice />} />
        {!uni && <Route path="/today" element={<SchoolToday />} />}
        {!uni && <Route path="/attendance" element={<Attendance />} />}
        {!uni && <Route path="/leaves" element={<Leaves />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    );
  }
  if (role === 'parent') {
    return (
      <Route element={<Shell />}>
        <Route path="/" element={<FamilyHome />} />
        <Route path="/leaves" element={<Leaves />} />
        <Route path="/fees" element={<FinancialAccount />} />
        <Route path="/notices" element={<Notices />} />
        <Route path="/settings" element={<MySettings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    );
  }
  if (role === 'staff') {
    return (
      <Route element={<Shell />}>
        <Route path="/queue" element={<Queue />} />
        <Route path="/insights" element={<Insights />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/settings" element={<MySettings />} />
        <Route path="/accounts" element={<Accounts />} />
        <Route path="/holds" element={<Holds />} />
        <Route path="/notices" element={<Notices />} />
        <Route path="/results" element={<Results />} />
        <Route path="/registrar" element={<Registrar />} />
        <Route path="/fees-office" element={<FeesOffice />} />
        <Route path="*" element={<Navigate to="/queue" replace />} />
      </Route>
    );
  }
  return (
    <Route element={<Shell />}>
      <Route path="/" element={role === 'student' ? (uni ? <AccountCenter /> : <StudentHome />) : <FacultyHome />} />
      {role === 'student' && uni && <Route path="/audit" element={<DegreeAudit />} />}
      <Route path="/hub" element={<HubList />} />
      <Route path="/hub/:code" element={<HubCourse />} />
      {role === 'student' && <Route path="/advisor" element={<Advisor />} />}
      {role === 'student' && <Route path="/instructors" element={<Instructors />} />}
      {role === 'student' && <Route path="/appointments" element={<Appointments />} />}
      {role === 'faculty' && <Route path="/schedule" element={<Schedule />} />}
      {role === 'faculty' && <Route path="/hours" element={<Hours />} />}
      <Route path="/messages" element={<Messages />} />
      <Route path="/reports" element={<Reports />} />
      <Route path="/reports/new" element={<ReportForm />} />
      <Route path="/settings" element={<MySettings />} />
      <Route path="/notices" element={<Notices />} />
      <Route path="/results" element={<Results />} />
      {role === 'student' && <Route path="/registration" element={<Registration />} />}
      {role === 'faculty' && <Route path="/registrar" element={<Registrar />} />}
      {!uni && role === 'faculty' && <Route path="/attendance" element={<Attendance />} />}
      {role === 'student' && <Route path="/fees" element={<FinancialAccount />} />}
      {!uni && role === 'student' && <Route path="/class" element={<FamilyHome />} />}
      {!uni && <Route path="/leaves" element={<Leaves />} />}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  );
}

export default function App() {
  const { user, booting } = useApp();
  if (booting) return <div className="boot"><Loading text="Opening Campusly…" /></div>;
  // A temporary password must be replaced before anything else.
  if (user && user.mustChangePassword) return <><ForcePassword /><Toast /></>;
  return (
    <>
      <Routes>
        {user ? RoleRoutes({ role: user.role, uni: !!(user.institution && user.institution.type === 'university') }) : (
          <>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<Home />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/apply" element={<Apply />} />
              <Route path="/apply/status" element={<ApplyStatus />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
            </Route>
            <Route path="/login" element={<Login />} />
            <Route path="/join" element={<Join />} />
            <Route path="/join/:code" element={<Join />} />
            <Route path="/company/login" element={<CompanyLogin />} />
            <Route path="/owner" element={<Navigate to="/company/login" replace />} />
            <Route path="/forgot" element={<Forgot />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        )}
      </Routes>
      <Toast />
    </>
  );
}
