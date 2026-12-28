import React, { useState } from 'react';
import { Plan, User, Language } from '../types';

interface SubscriptionPageProps {
  onSubscribe: (plan: Plan) => void;
  onBack: () => void;
  currentUser: User | null;
  lang?: Language;
}

const PLANS: Plan[] = [
  { id: 'daily', name: 'Acceso Diario', price: 4.99, durationDays: 1, description: 'Desbloquea todos los picks de las próximas 24 horas.' },
  { id: 'weekly', name: 'Pase Semanal', price: 29.99, durationDays: 7, description: 'Ideal para seguir las competiciones europeas y NBA.', popular: true },
  { id: 'monthly', name: 'Picks Pro Mensual', price: 99.99, durationDays: 30, description: 'Acceso ilimitado y soporte prioritario de analistas.' },
];

/**
 * Pantalla de planes con el aspecto original, pero SIN cobro: el premium
 * aún no está a la venta. Sin checkout simulado ni datos de pago.
 */
const SubscriptionPage: React.FC<SubscriptionPageProps> = ({ onBack }) => {
  const [notice, setNotice] = useState(false);

  const calculateDiscount = (plan: Plan) => {
    if (plan.id === 'daily') return null;
    const dailyRef = 4.99;
    const standardPrice = dailyRef * plan.durationDays;
    const discount = ((standardPrice - plan.price) / standardPrice) * 100;
    return Math.round(discount);
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-8 duration-700 max-w-6xl mx-auto px-4 py-8">
      <div className="text-center mb-12 flex flex-col items-center">
        <h2 className="text-4xl md:text-5xl font-black text-[#001F3F] dark:text-white mb-4 uppercase">
          Pásate al <span className="text-emerald-600 dark:text-[#FF3B30]">Nivel Pro</span>
        </h2>
        <p className="text-gray-500 dark:text-[#C8C8C8] text-lg max-w-2xl mx-auto font-medium">
Pronósticos con probabilidades, registro a la vista y sin promesas de ganancia. +18, juega con responsabilidad.
        </p>
        <p className="mt-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/30 text-amber-800 dark:text-amber-300 text-sm font-bold rounded-2xl px-5 py-3 max-w-2xl">
          El premium aún no está a la venta: primero toca demostrar yield positivo con el registro público.
          No se cobra nada ni se piden datos de pago.
        </p>
        {notice && (
          <p className="mt-4 text-sm font-black text-emerald-600 dark:text-[#00FF00] uppercase tracking-widest">
            Próximamente · sin cobro por ahora
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16 items-end">
        {PLANS.map((plan) => {
          const discount = calculateDiscount(plan);
          return (
            <div 
              key={plan.id}
              className={`relative bg-white dark:bg-[#121212] rounded-[2rem] p-8 border-2 transition-all transform hover:-translate-y-2 hover:shadow-2xl flex flex-col ${
                plan.popular ? 'border-emerald-500 dark:border-[#FF3B30] shadow-emerald-100 dark:shadow-red-900/10 shadow-2xl scale-105 z-10' : 'border-gray-100 dark:border-[#232323]'
              }`}
            >
              <div className="mb-8">
                <span className="text-emerald-600 dark:text-[#FF3B30] font-bold text-sm uppercase tracking-widest">{plan.name}</span>
                <div className="mt-4 flex items-baseline">
                  <span className="text-5xl font-black text-[#001F3F] dark:text-white">{plan.price}€</span>
                  <span className="text-gray-400 dark:text-[#6E6E6E] ml-2 font-bold uppercase">/{plan.id === 'daily' ? 'DÍA' : 'PLAN'}</span>
                </div>
                {discount && (
                  <span className="inline-block mt-3 bg-emerald-500 dark:bg-[#FF3B30] text-white text-xs font-black px-3 py-1 rounded-lg">AHORRA {discount}%</span>
                )}
              </div>

              <p className="text-gray-400 dark:text-[#C8C8C8] text-sm leading-relaxed mb-8 flex-grow font-medium">{plan.description}</p>

              <button 
                onClick={() => setNotice(true)}
                className={`w-full py-5 rounded-2xl font-black text-lg transition-all active:scale-95 flex items-center justify-center shadow-xl ${
                  plan.popular ? 'bg-emerald-500 dark:bg-[#FF3B30] text-white' : 'bg-[#001F3F] dark:bg-black text-white'
                }`}
              >
                PRÓXIMAMENTE · SIN COBRO
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-12 text-center">
        <button onClick={onBack} className="text-gray-400 dark:text-[#6E6E6E] hover:text-[#001F3F] dark:hover:text-white font-bold text-sm transition-colors flex items-center mx-auto">
          <i className="fas fa-arrow-left mr-2"></i> VOLVER A LA JORNADA
        </button>
      </div>
    </div>
  );
};

export default SubscriptionPage;
