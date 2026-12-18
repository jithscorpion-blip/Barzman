import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { AppProvider } from './state';
import { Footer, Header, HelpFab, RequireLogin } from './components';
import { Account, Checkout, Help, Home, Login, OrderDetail, Orders, Shop, Subscribe } from './pages/customer';
import { Admin } from './pages/admin';
import './styles.css';

function Site({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return <><Header /><main>{children}</main><Footer /><HelpFab /></>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/admin" element={<Admin />} />
          <Route path="/" element={<Site><Home /></Site>} />
          <Route path="/shop" element={<Site><Shop /></Site>} />
          <Route path="/checkout" element={<Site><Checkout /></Site>} />
          <Route path="/subscribe" element={<Site><Subscribe /></Site>} />
          <Route path="/login" element={<Site><Login /></Site>} />
          <Route path="/orders" element={<Site><RequireLogin><Orders /></RequireLogin></Site>} />
          <Route path="/orders/:id" element={<Site><RequireLogin><OrderDetail /></RequireLogin></Site>} />
          <Route path="/account" element={<Site><RequireLogin><Account /></RequireLogin></Site>} />
          <Route path="/help" element={<Site><RequireLogin><Help /></RequireLogin></Site>} />
          <Route path="*" element={<Site><Home /></Site>} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  </StrictMode>,
);
