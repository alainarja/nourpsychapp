// Registers every /api/v1 endpoint (side-effect imports) and exposes the dispatcher.
import './endpoints/account';
import './endpoints/care';
import './endpoints/marketplace';
import './endpoints/wellbeing';
import './endpoints/pro';
import './endpoints/org';

export { dispatch, routeTable } from './router';
