/**
 * Seed helpers. Each one records what it created on the tracker it is given, so
 * a test file can delete exactly its own documents and nothing else.
 */
import mongoose from 'mongoose';

export const createTracker = () => ({ users: [], foods: [], orders: [], promos: [] });

export const cleanup = async (models, tracker) => ({
    orders: (await models.order.deleteMany({ _id: { $in: tracker.orders } })).deletedCount,
    foods: (await models.food.deleteMany({ _id: { $in: tracker.foods } })).deletedCount,
    users: (await models.user.deleteMany({ _id: { $in: tracker.users } })).deletedCount,
    promos: (await models.promo.deleteMany({ _id: { $in: tracker.promos } })).deletedCount,
});

let unique = 0;
const nextId = () => `${Date.now()}-${(unique += 1)}`;

export const seedUser = async (models, tracker, { role = 'user', cartData = {} } = {}) => {
    const user = await models.user.create({
        name: `Test ${role}`,
        email: `test-${role}-${nextId()}@example.test`,
        // Tests authenticate with a signed token, so no login round-trip is needed.
        password: 'not-a-real-hash',
        role,
        cartData,
    });
    tracker.users.push(user._id);
    return user;
};

export const seedFood = async (models, tracker, overrides = {}) => {
    const food = await models.food.create({
        name: `Test Dish ${nextId()}`,
        description: 'A dish that exists only inside the test database',
        price: 200,
        image: `test-${nextId()}.png`,
        category: 'Salad',
        ...overrides,
    });
    tracker.foods.push(food._id);
    return food;
};

export const seedOrder = async (models, tracker, user, overrides = {}) => {
    const order = await models.order.create({
        userId: user._id,
        items: [
            {
                foodId: new mongoose.Types.ObjectId(),
                name: 'Historic Dish',
                price: 200,
                quantity: 2,
            },
        ],
        address: {
            firstName: 'Test',
            lastName: 'Customer',
            email: 'customer@example.test',
            street: '1 Test Street',
            city: 'Testville',
            state: 'TS',
            zipCode: '000001',
            country: 'India',
            phone: '9999999999',
        },
        subtotal: 400,
        deliveryFee: 120,
        discount: 0,
        amount: 520,
        payment: false,
        ...overrides,
    });
    tracker.orders.push(order._id);
    return order;
};

export const seedPromo = async (models, tracker, overrides = {}) => {
    const promo = await models.promo.create({
        code: `TEST${nextId()}`.toUpperCase().replace(/-/g, ''),
        type: 'flat',
        value: 100,
        usedCount: 0,
        ...overrides,
    });
    tracker.promos.push(promo._id);
    return promo;
};
