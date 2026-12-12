import { Navigate } from 'react-router-dom';

// Forgotten passwords are handled on the sign-in page: enter your ID, then "First time or forgot password?".
export function Forgot() {
  return <Navigate to="/login" replace state={{ forgot: true }} />;
}
