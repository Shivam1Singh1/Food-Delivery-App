import basket_icon from './basket_icon.png';
import logo from './logo.png';
import search_icon from './search_icon.png';

import menu_1 from './menu_1.png';
import menu_2 from './menu_2.png';
import menu_3 from './menu_3.png';
import menu_4 from './menu_4.png';
import menu_5 from './menu_5.png';
import menu_6 from './menu_6.png';
import menu_7 from './menu_7.png';
import menu_8 from './menu_8.png';

import add_icon_white from './add_icon_white.png';
import add_icon_green from './add_icon_green.png';
import remove_icon_red from './remove_icon_red.png';
import app_store from './app_store.png';
import play_store from './play_store.png';
import linkedin_icon from './linkedin_icon.png';
import facebook_icon from './facebook_icon.png';
import twitter_icon from './twitter_icon.png';
import cross_icon from './cross_icon.png';
import selector_icon from './selector_icon.png';
import profile_icon from './profile_icon.png';
import bag_icon from './bag_icon.png';
import logout_icon from './logout_icon.png';
import parcel_icon from './parcel_icon.png';

export const assets = {
    logo,
    basket_icon,
    search_icon,
    add_icon_green,
    add_icon_white,
    remove_icon_red,
    app_store,
    play_store,
    linkedin_icon,
    facebook_icon,
    twitter_icon,
    cross_icon,
    selector_icon,
    profile_icon,
    logout_icon,
    bag_icon,
    parcel_icon,
};

/**
 * Chip artwork for the storefront categories, keyed by category name.
 *
 * The category *list* comes from GET /api/config -- this map only supplies the
 * bundled picture for each one, so a category the server adds still renders
 * (without art) rather than disappearing. The dishes themselves come from
 * GET /api/food/list, and the hero image is served from /public.
 */
export const categoryImages = {
    Salad: menu_1,
    Rolls: menu_2,
    Deserts: menu_3,
    Sandwich: menu_4,
    Cake: menu_5,
    'Pure Veg': menu_6,
    Pasta: menu_7,
    Noodles: menu_8,
};
