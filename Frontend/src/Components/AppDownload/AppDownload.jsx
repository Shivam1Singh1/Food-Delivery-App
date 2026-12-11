import './AppDownload.css';
import { assets } from '../../assets/assets';

const AppDownload = () => (
    <section className="app-download" id="app-download">
        <div className="app-download-inner">
            <h2 className="section-heading">
                For a better experience,
                <br /> download the Tomato app
            </h2>
            <p className="muted">
                Track your order live, save your favourite dishes and check out faster.
            </p>
            <div className="app-download-platforms">
                <a href="#app-download" aria-label="Download on Google Play">
                    <img src={assets.play_store} alt="Google Play" />
                </a>
                <a href="#app-download" aria-label="Download on the App Store">
                    <img src={assets.app_store} alt="App Store" />
                </a>
            </div>
        </div>
    </section>
);

export default AppDownload;
