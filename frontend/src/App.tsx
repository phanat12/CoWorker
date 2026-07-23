import { Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import JobOrder from "./pages/JobOrder";
import OrderDetail from "./pages/OrderDetail";
import StatusBoard from "./pages/StatusBoard";
import AdminApp from "./pages/admin/AdminApp";

/**
 * Public routes are explicit. Everything else falls through to the admin SPA,
 * which shows only a bare password box until authenticated (SPEC 8.1) — so the
 * secret admin path is never referenced anywhere in the public bundle.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/job/:id" element={<JobOrder />} />
      <Route path="/o/:code" element={<OrderDetail />} />
      <Route path="/status" element={<StatusBoard />} />
      <Route path="*" element={<AdminApp />} />
    </Routes>
  );
}
