import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Painel } from './pages/Painel';
import { Processos } from './pages/Processos';
import { ProcessoForm } from './pages/ProcessoForm';
import { ProcessoDetalhe } from './pages/ProcessoDetalhe';
import { Notas } from './pages/Notas';
import { Unidades } from './pages/Unidades';
import { Usuarios } from './pages/Usuarios';
import { MinhaConta } from './pages/MinhaConta';
import { Configuracoes } from './pages/Configuracoes';
import { LayoutProvider } from './aparencia';
import './estilo.css';

function Protegido({ children, admin = false, semFiscal = false }: { children: React.ReactNode; admin?: boolean; semFiscal?: boolean }) {
  const { usuario, carregando } = useAuth();
  if (carregando) return <p className="carregando">Carregando…</p>;
  if (!usuario) return <Navigate to="/login" replace />;
  if (admin && usuario.perfil !== 'admin') return <Navigate to="/" replace />;
  if (semFiscal && usuario.perfil === 'fiscal') return <Navigate to="/" replace />;
  return <>{children}</>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LayoutProvider>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Protegido><Layout /></Protegido>}>
            <Route index element={<Painel />} />
            <Route path="processos" element={<Processos />} />
            <Route path="processos/novo" element={<Protegido semFiscal><ProcessoForm /></Protegido>} />
            <Route path="processos/:id" element={<ProcessoDetalhe />} />
            <Route path="processos/:id/editar" element={<ProcessoForm />} />
            <Route path="notas" element={<Notas />} />
            <Route path="unidades" element={<Protegido semFiscal><Unidades /></Protegido>} />
            <Route path="usuarios" element={<Protegido admin><Usuarios /></Protegido>} />
            <Route path="conta" element={<MinhaConta />} />
            <Route path="configuracoes" element={<Protegido admin><Configuracoes /></Protegido>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </LayoutProvider>
  </React.StrictMode>,
);
