import './OrderTimeline.css';
import useStore from '../../hooks/useStore';

/** Horizontal progress tracker driven by the order status string. */
const OrderTimeline = ({ status }) => {
    // The lifecycle comes from /api/config, so adding a stage server-side
    // shows up here without a client change.
    const { orderStatuses } = useStore();

    if (status === 'Cancelled') {
        return (
            <div className="timeline-cancelled">
                <span className="dot" /> This order was cancelled
            </div>
        );
    }

    // An unrecognised status falls back to the first step rather than rendering nothing.
    const currentIndex = Math.max(orderStatuses.indexOf(status), 0);

    return (
        <ol className="timeline" aria-label={`Order status: ${status}`}>
            {orderStatuses.map((step, index) => {
                const state =
                    index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'upcoming';

                return (
                    <li className={`timeline-step ${state}`} key={step}>
                        <span className="timeline-marker" aria-hidden="true">
                            {state === 'done' ? '✓' : index + 1}
                        </span>
                        <span className="timeline-label">{step}</span>
                        {index < orderStatuses.length - 1 && <span className="timeline-bar" />}
                    </li>
                );
            })}
        </ol>
    );
};

export default OrderTimeline;
