import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';

export function Layout() {
  const { usuario, sair } = useAuth();
  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <strong>Processos</strong>
          <span>Secretaria da Cultura</span>
        </div>
        <nav>
          <NavLink to="/" end>Painel</NavLink>
          <NavLink to="/processos">Processos</NavLink>
          <NavLink to="/notas">Notas fiscais</NavLink>
          <NavLink to="/unidades">Unidades gestoras</NavLink>
          {usuario?.perfil === 'admin' && <NavLink to="/usuarios">Usuários</NavLink>}
          <NavLink to="/senha">Minha senha</NavLink>
        </nav>
        <div className="quem">
          <span>{usuario?.nome}</span>
          <button className="link" onClick={sair}>Sair</button>
        </div>
      </aside>
      <main className="conteudo"><Outlet /></main>
    </div>
  );
}
