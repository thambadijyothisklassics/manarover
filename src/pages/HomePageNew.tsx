import DeliveryLocations from "../components/DeliveryLocations";
import DeliveryTimings from "../components/DeliveryTimings";
import HeroNew from "../components/HeroNew";
import Marquee from "../components/Marquee";
import { ShopDeliveryLanding } from "../components/ShopCategoryMenu";
import StartJourney from "../components/StartJourney";
import Testimonials from "../components/Testimonials";
import UpcomingOfferings from "../components/UpcomingOfferings";
import WhyChoose from "../components/WhyChoose";

const HomePageNew = () => {
  return (
    <div className="public-order-page">
      <HeroNew />
      <ShopDeliveryLanding />
      <div className="public-order-shell">
        <div className="public-order-homepage-sections">
          <Marquee />
          <WhyChoose />
          <DeliveryLocations />
          <DeliveryTimings />
          <StartJourney />
          <UpcomingOfferings />
          <Testimonials />
        </div>
      </div>
    </div>
  );
};

export default HomePageNew;
