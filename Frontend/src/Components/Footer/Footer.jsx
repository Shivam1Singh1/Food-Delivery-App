import { Link } from 'react-router-dom';
import './Footer.css';
import { assets } from '../../assets/assets';

const Footer = () => (
    <footer className="footer" id="footer">
        <div className="footer-inner app">
            <div className="footer-content-left">
                <img src={assets.logo} alt="Tomato" className="footer-logo" />
                <p>
                    Indulge in every bite with our app, where every meal is a delightful journey
                    of flavors. Taste the magic, one dish at a time.
                </p>
                <div className="footer-social-icon">
                    <a href="#footer" aria-label="Facebook">
                        <img src={assets.facebook_icon} alt="" />
                    </a>
                    <a href="#footer" aria-label="Twitter">
                        <img src={assets.twitter_icon} alt="" />
                    </a>
                    <a href="#footer" aria-label="LinkedIn">
                        <img src={assets.linkedin_icon} alt="" />
                    </a>
                </div>
            </div>

            <div className="footer-content-center">
                <h2>Company</h2>
                <ul>
                    <li>
                        <Link to="/">Home</Link>
                    </li>
                    <li>
                        <a href="#explore-menu">Menu</a>
                    </li>
                    <li>
                        <Link to="/myorders">My Orders</Link>
                    </li>
                    <li>
                        <a href="#app-download">Mobile App</a>
                    </li>
                </ul>
            </div>

            <div className="footer-content-right">
                <h2>Get in touch</h2>
                <ul>
                    <li>
                        <a href="tel:+919129172281">+91 91291 72281</a>
                    </li>
                    <li>
                        <a href="mailto:shivamsingh16mar@gmail.com">
                            shivamsingh16mar@gmail.com
                        </a>
                    </li>
                </ul>
            </div>
        </div>

        <div className="footer-bottom app">
            <hr />
            <p className="footer-copyright">
                &copy; {new Date().getFullYear()} Tomato Food App. All rights reserved.
            </p>
        </div>
    </footer>
);

export default Footer;
