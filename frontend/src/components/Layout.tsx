import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';
import { useLayout } from '../aparencia';
import { PERFIL } from '../formato';

export function Layout() {
  const { usuario, sair } = useAuth();
  const { layout } = useLayout();
  const admin = usuario?.perfil === 'admin';
  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <strong>{layout?.textos.nome_sistema ?? 'Processos'}</strong>
          {layout?.textos.subtitulo && <span>{layout.textos.subtitulo}</span>}
        </div>
        <nav>
          <NavLink to="/" end>Painel</NavLink>
          <NavLink to="/processos">Processos</NavLink>
          <NavLink to="/notas">Notas fiscais</NavLink>
          {usuario?.perfil !== 'fiscal' && <NavLink to="/unidades">Unidades gestoras</NavLink>}
          {admin && <NavLink to="/usuarios">Usuários</NavLink>}
          {admin && <NavLink to="/configuracoes">Configurações</NavLink>}
          <NavLink to="/conta">Minha conta</NavLink>
        </nav>
        <div className="quem">
          <span>{usuario?.nome}{usuario && <small className="perfil"> · {PERFIL[usuario.perfil].toLowerCase()}</small>}</span>
          <button className="link" onClick={sair}>Sair</button>
        </div>
      </aside>
      <main className="conteudo"><Outlet /></main>
    </div>
  );
}
