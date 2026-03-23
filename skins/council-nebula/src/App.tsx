import { Route, Switch, Link } from 'wouter';
import Home from './pages/Home';
import CreateGame from './pages/CreateGame';
import CreateSeason from './pages/CreateSeason';
import SeasonManage from './pages/SeasonManage';
import Admin from './pages/Admin';
import AdminGame from './pages/AdminGame';
import JoinGame from './pages/JoinGame';
import Assignment from './pages/Assignment';
import Respond from './pages/Respond';
import Lobby from './pages/Lobby';
import Deliberation from './pages/Deliberation';
import Archive from './pages/Archive';
import NotFound from './pages/NotFound';

const App = () => {
  return (
    <div className="shell">
      <nav className="nav">
        <Link href="/">
          <a className="nav__brand">Council Nebula</a>
        </Link>
        <div className="nav__links">
          <Link href="/create">
            <a>Create Game</a>
          </Link>
          <Link href="/season/create">
            <a>Create Season</a>
          </Link>
          <Link href="/season/manage">
            <a>Question Console</a>
          </Link>
          <Link href="/admin">
            <a>Admin</a>
          </Link>
        </div>
      </nav>

      <main>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/create" component={CreateGame} />
          <Route path="/season/create" component={CreateSeason} />
          <Route path="/season/manage" component={SeasonManage} />
          <Route path="/admin" component={Admin} />
          <Route path="/admin/:id">
            {(params) => <AdminGame councilId={params.id} />}
          </Route>
          <Route path="/join/:code">
            {(params) => <JoinGame code={params.code} />}
          </Route>
          <Route path="/game/:id/assignment">
            {(params) => <Assignment gameId={params.id} />}
          </Route>
          <Route path="/game/:id/respond">
            {(params) => <Respond gameId={params.id} />}
          </Route>
          <Route path="/game/:id/lobby">
            {(params) => <Lobby gameId={params.id} />}
          </Route>
          <Route path="/game/:id/deliberation">
            {(params) => <Deliberation gameId={params.id} />}
          </Route>
          <Route path="/game/:id/archive">
            {(params) => <Archive gameId={params.id} />}
          </Route>
          <Route component={NotFound} />
        </Switch>
      </main>
    </div>
  );
};

export default App;
