import { useState } from 'react';
import './Home.css';
import Header from '../../Components/Header/Header';
import ExploreMenu from '../../Components/ExploreMenu/ExploreMenu';
import FoodDisplay from '../../Components/FoodDisplay/FoodDisplay';
import AppDownload from '../../Components/AppDownload/AppDownload';

const Home = ({ setShowLogin }) => {
    const [category, setCategory] = useState('All');

    return (
        <>
            <Header />
            <ExploreMenu category={category} setCategory={setCategory} />
            {/* Rendered once. The previous version mounted this twice, which
                duplicated the whole menu on screen. */}
            <FoodDisplay category={category} setShowLogin={setShowLogin} />
            <AppDownload />
        </>
    );
};

export default Home;
