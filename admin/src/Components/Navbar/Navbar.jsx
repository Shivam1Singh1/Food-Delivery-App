import './Navbar.css';
import { assets } from '../../assets/assets';
import useAuth from '../../hooks/useAuth';

const Navbar = () => {
  const { admin, logout } = useAuth();

  return (
    <header className="navbar">
      <img src={assets.logo} alt="Tomato" className="logo" />

      <div className="navbar-right">
        <div className="navbar-admin">
          <p className="navbar-admin-name">{admin?.name ?? 'Admin'}</p>
          <p className="navbar-admin-email">{admin?.email}</p>
        </div>
        <img src={assets.profile_image} alt="" className="profile" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => logout()}>
          Sign out
        </button>
      </div>
    </header>
  );
};

export default Navbar;
