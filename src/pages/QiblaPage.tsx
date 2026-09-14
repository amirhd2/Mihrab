import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Compass, MapPin, AlertCircle, RefreshCw, CheckCircle2 } from 'lucide-react';

const MECCA_LAT = 21.422487;
const MECCA_LNG = 39.826206;

function toRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number) {
  return (radians * 180) / Math.PI;
}

function calculateQiblaBearing(lat: number, lng: number): number {
  const phiK = toRadians(MECCA_LAT);
  const lambdaK = toRadians(MECCA_LNG);
  const phi = toRadians(lat);
  const lambda = toRadians(lng);

  const y = Math.sin(lambdaK - lambda);
  const x = Math.cos(phi) * Math.tan(phiK) - Math.sin(phi) * Math.cos(lambdaK - lambda);
  
  let qibla = toDegrees(Math.atan2(y, x));
  return (qibla + 360) % 360; // Normalize to 0-360
}

const QiblaPage: React.FC = () => {
  const navigate = useNavigate();
  const [permissionGranted, setPermissionGranted] = useState<boolean | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [qiblaBearing, setQiblaBearing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accuracy, setAccuracy] = useState<number>(0);
  const [isCalibrating, setIsCalibrating] = useState<boolean>(true);

  // Get user location
  const fetchLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError('مرورگر شما از قابلیت مکان‌یابی پشتیبانی نمی‌کند.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const bearing = calculateQiblaBearing(latitude, longitude);
        setQiblaBearing(bearing);
        setError(null);
      },
      (err) => {
        if (err.code === 1) setError('دسترسی به موقعیت مکانی (GPS) مسدود است. لطفاً از تنظیمات مرورگر دسترسی به Location را فعال کنید.');
        else if (err.code === 2) setError('سیگنال GPS یافت نشد. لطفاً مطمئن شوید GPS گوشی روشن است.');
        else setError('خطا در دریافت موقعیت مکانی. لطفا دوباره تلاش کنید.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, []);

  // Handle device orientation
  const handleOrientation = useCallback((event: DeviceOrientationEvent) => {
    let alpha = event.alpha; // 0-360
    
    // WebKit compass heading (iOS)
    if ('webkitCompassHeading' in event) {
      alpha = (event as any).webkitCompassHeading;
    } else if (alpha !== null) {
      // Android / Standard (Alpha is relative to Earth's coordinate frame if absolute)
      // Note: DeviceOrientationEvent might not be absolute. We might need absolute event.
      // We will try absolute first.
      alpha = 360 - alpha; // Convert to compass heading (clockwise from North)
    }

    if (alpha !== null) {
      setHeading(alpha);
      setIsCalibrating(false);
    }
  }, []);

  const handleAbsoluteOrientation = useCallback((event: DeviceOrientationEvent) => {
    let alpha = event.alpha;
    if (alpha !== null) {
      alpha = 360 - alpha; // Convert counter-clockwise alpha to clockwise heading
      setHeading(alpha);
      setIsCalibrating(false);
    }
  }, []);

  const requestAccess = useCallback(async () => {
    setError(null);
    fetchLocation();

    // Check for iOS 13+ DeviceOrientationEvent.requestPermission
    if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      try {
        const permissionState = await (DeviceOrientationEvent as any).requestPermission();
        if (permissionState === 'granted') {
          setPermissionGranted(true);
          window.addEventListener('deviceorientation', handleOrientation, true);
        } else {
          setError('دسترسی به سنسور حرکتی داده نشد.');
          setPermissionGranted(false);
        }
      } catch (err) {
        setError('خطا در درخواست مجوز سنسور.');
        setPermissionGranted(false);
      }
    } else {
      // Non-iOS devices (Android)
      setPermissionGranted(true);
      
      // Bind to BOTH events to ensure we catch the compass data on all Android versions
      window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
      window.addEventListener('deviceorientation', handleOrientation, true);
    }
  }, [fetchLocation, handleOrientation, handleAbsoluteOrientation]);

  useEffect(() => {
    // We don't automatically request access to avoid being blocked by browser policies
    // User must click a button to initiate.
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
    };
  }, [handleOrientation, handleAbsoluteOrientation]);

  // Calculate rotation for Qibla pointer
  // If heading is 90 (East), and Qibla is 225 (SW), we need to rotate pointer by (225 - 90) = 135 degrees relative to screen top.
  let pointerRotation = 0;
  let isFacingQibla = false;
  let compassRotation = 0;

  if (heading !== null && qiblaBearing !== null) {
    compassRotation = -heading; // Rotate compass background so North stays up relative to world
    pointerRotation = qiblaBearing - heading; 
    
    // Normalize to -180 to 180 for shortest path animation
    pointerRotation = ((pointerRotation + 180) % 360) - 180;
    if (pointerRotation < -180) pointerRotation += 360;

    // Tolerance of +/- 5 degrees to turn green
    if (Math.abs(pointerRotation) < 5) {
      isFacingQibla = true;
    }
  }

  return (
    <div className="min-h-screen bg-surface-base text-primary-theme flex flex-col" dir="rtl">
      {/* App Bar */}
      <header className="sticky top-0 z-50 flex items-center h-14 sm:h-16 px-4 bg-surface-base/80 backdrop-blur-xl border-b border-theme/20 shadow-xs">
        <button
          onClick={() => navigate(-1)}
          className="p-2 -mr-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          aria-label="بازگشت"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
        <h1 className="text-lg sm:text-xl font-bold mr-3 font-persian">قبله‌نما</h1>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-6 max-w-md mx-auto w-full">
        
        {permissionGranted === null ? (
          <div className="flex flex-col items-center text-center space-y-6">
            <div className="w-24 h-24 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Compass className="w-12 h-12" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold">جهت‌یابی قبله</h2>
              <p className="text-sm text-secondary-theme leading-relaxed">
                برای نمایش دقیق قبله، به دسترسی موقعیت مکانی (GPS) و سنسور قطب‌نمای گوشی نیاز داریم.
              </p>
            </div>
            <button
              onClick={requestAccess}
              className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-md transition-all active:scale-95 flex items-center gap-2"
            >
              <MapPin className="w-5 h-5" />
              اجازه دسترسی و شروع
            </button>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center text-center space-y-4 bg-red-50 dark:bg-red-900/10 p-6 rounded-2xl border border-red-200 dark:border-red-800/30">
            <AlertCircle className="w-12 h-12 text-red-500" />
            <p className="text-sm text-red-700 dark:text-red-400 font-medium leading-relaxed">{error}</p>
            <button
              onClick={requestAccess}
              className="mt-2 px-5 py-2.5 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 rounded-xl font-bold transition-colors flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              تلاش مجدد
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center w-full">
            
            {/* Status Message */}
            <div className="mb-12 flex justify-center items-center h-16 w-full max-w-sm">
              {qiblaBearing === null ? (
                <div className="bg-surface-card px-6 py-3.5 rounded-2xl shadow-sm border border-theme/10 flex items-center gap-3 w-full justify-center">
                  <RefreshCw className="w-5 h-5 text-secondary-theme animate-spin" />
                  <p className="text-secondary-theme font-medium text-sm sm:text-base">در حال یافتن موقعیت مکانی...</p>
                </div>
              ) : heading === null ? (
                <div className="bg-surface-card px-6 py-3.5 rounded-2xl shadow-sm border border-theme/10 flex items-center gap-3 w-full justify-center">
                  <Compass className="w-5 h-5 text-secondary-theme animate-pulse" />
                  <p className="text-secondary-theme font-medium text-sm sm:text-base">در حال کالیبره کردن قطب‌نما...</p>
                </div>
              ) : isFacingQibla ? (
                <div className="bg-emerald-500/10 dark:bg-emerald-900/30 px-6 py-3.5 rounded-2xl shadow-[0_0_20px_rgba(16,185,129,0.15)] border border-emerald-500/30 flex items-center gap-3 w-full justify-center animate-in zoom-in duration-300">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-emerald-700 dark:text-emerald-300 font-bold text-base sm:text-lg">شما رو به قبله هستید</p>
                </div>
              ) : (
                <div className="bg-surface-card px-6 py-3.5 rounded-2xl shadow-sm border border-theme/10 flex items-center gap-3 w-full justify-center">
                  <Compass className="w-5 h-5 text-secondary-theme" />
                  <p className="text-secondary-theme font-medium text-base sm:text-lg">گوشی را بچرخانید</p>
                </div>
              )}
            </div>

            {/* Compass Container */}
            <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
              
              {/* Glow Behind Compass (Active state) */}
              <div 
                className={`absolute inset-0 rounded-full transition-opacity duration-700 pointer-events-none blur-2xl ${isFacingQibla ? 'bg-emerald-500/30 opacity-100' : 'opacity-0'}`} 
              />

              {/* Fixed Phone Heading Indicator (Top) */}
              <div className="absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 flex flex-col items-center pointer-events-none drop-shadow-md">
                <svg width="24" height="20" viewBox="0 0 24 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 2L22 18H2L12 2Z" className="fill-emerald-500 dark:fill-emerald-400" />
                </svg>
              </div>

              {/* Outer Compass Dial */}
              <div 
                className="absolute inset-0 rounded-full border border-theme/20 bg-gradient-to-tr from-surface-card to-surface-base shadow-[inset_0_4px_24px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_4px_24px_rgba(255,255,255,0.02)] transition-transform duration-300 ease-out flex items-center justify-center"
                style={{ transform: `rotate(${compassRotation}deg)` }}
              >
                {/* Beautiful Classic Magnetic Needle */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
                  <svg width="40" height="220" viewBox="0 0 40 220" fill="none" xmlns="http://www.w3.org/2000/svg" className="drop-shadow-lg scale-90 sm:scale-100 transition-transform duration-500">
                    {/* North Side */}
                    <path d="M20 20 L30 110 L20 110 Z" fill="#EF4444" />
                    <path d="M20 20 L10 110 L20 110 Z" fill="#B91C1C" />
                    {/* South Side */}
                    <path d="M20 200 L30 110 L20 110 Z" fill="#F8FAFC" />
                    <path d="M20 200 L10 110 L20 110 Z" fill="#94A3B8" />
                  </svg>
                </div>

                {/* Detailed markings */}
                {[...Array(72)].map((_, i) => (
                  <div 
                    key={i} 
                    className="absolute w-0.5 h-full py-2 flex flex-col justify-between items-center"
                    style={{ transform: `rotate(${i * 5}deg)` }}
                  >
                    <div className={`w-full rounded-full ${i % 18 === 0 ? 'h-4 bg-primary-theme' : i % 9 === 0 ? 'h-3 bg-secondary-theme/60' : 'h-1.5 bg-theme/15'}`} />
                  </div>
                ))}
                
                {/* Cardinal Directions */}
                <div className="absolute top-7 flex flex-col items-center">
                  <span className="text-red-500 font-bold text-xl leading-none font-mono">N</span>
                  <span className="text-[10px] text-red-500/80 font-bold mt-0.5">شمال</span>
                </div>
                <div className="absolute bottom-7 flex flex-col items-center">
                  <span className="text-primary-theme font-bold text-xl leading-none font-mono rotate-180">S</span>
                  <span className="text-[10px] text-secondary-theme font-bold rotate-180 mt-0.5">جنوب</span>
                </div>
                <div className="absolute right-7 flex flex-col items-center -rotate-90">
                  <span className="text-primary-theme font-bold text-xl leading-none font-mono">E</span>
                  <span className="text-[10px] text-secondary-theme font-bold mt-0.5">شرق</span>
                </div>
                <div className="absolute left-7 flex flex-col items-center rotate-90">
                  <span className="text-primary-theme font-bold text-xl leading-none font-mono">W</span>
                  <span className="text-[10px] text-secondary-theme font-bold mt-0.5">غرب</span>
                </div>
              </div>

              {/* Kaaba Direction Pointer Container */}
              {qiblaBearing !== null && (
                <div 
                  className="absolute inset-1 transition-transform duration-300 ease-out z-10 rounded-full"
                  style={{ transform: `rotate(${pointerRotation}deg)` }}
                >
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none">
                    
                    {/* Glowing effect strictly around Kaaba */}
                    <div className={`absolute -inset-4 rounded-full transition-opacity duration-700 blur-md ${isFacingQibla ? 'bg-emerald-500/40 opacity-100' : 'opacity-0'}`} />

                    {/* Kaaba SVG Icon */}
                    <div className={`relative flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-xl shadow-lg transition-all duration-500 z-10 ${isFacingQibla ? 'scale-110 shadow-emerald-500/40 ring-2 ring-emerald-400' : 'scale-100 shadow-black/10 border border-theme/10 bg-surface-card'}`}>
                      <svg width="32" height="36" viewBox="0 0 28 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="drop-shadow-sm">
                        {/* Base Kaaba Cube */}
                        <path d="M4 8H24V28H4V8Z" fill={isFacingQibla ? '#10B981' : '#1A1A1A'} className="transition-colors duration-500" />
                        {/* Gold Band */}
                        <path d="M4 14H24V16H4V14Z" fill="#F59E0B" />
                        <path d="M4 17H24V18H4V17Z" fill="#F59E0B" />
                        {/* Door */}
                        <path d="M15 20H19V28H15V20Z" fill="#D97706" />
                      </svg>
                    </div>

                    {/* Dynamic Pointer Line */}
                    <div className={`w-1 h-24 sm:h-28 mt-2 rounded-full transition-colors duration-500 ${isFacingQibla ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.8)]' : 'bg-theme/20'}`} />
                  </div>
                </div>
              )}
              
              {/* Center Pivot */}
              <div className="absolute w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-surface-card border-[3px] border-theme z-20 shadow-md flex items-center justify-center">
                <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-colors duration-500 ${isFacingQibla ? 'bg-emerald-500' : 'bg-red-500'}`} />
              </div>

            </div>

            {/* Debug info (optional, can be hidden) */}
            <div className="mt-14 flex items-center justify-center gap-12 text-sm font-mono text-secondary-theme/70 bg-surface-card px-6 py-3 rounded-2xl border border-theme/10 shadow-sm">
              <div className="text-center">
                <div className="text-[11px] uppercase tracking-wider mb-0.5">قبله</div>
                <div className="font-bold text-primary-theme">{qiblaBearing !== null ? `${Math.round(qiblaBearing)}°` : '---'}</div>
              </div>
              <div className="text-center">
                <div className="text-[11px] uppercase tracking-wider mb-0.5">گوشی</div>
                <div className="font-bold text-primary-theme">{heading !== null ? `${Math.round(heading)}°` : '---'}</div>
              </div>
            </div>

            <div className="mt-8 text-center px-6">
              <p className="text-[11px] sm:text-xs text-secondary-theme/80 leading-relaxed max-w-sm mx-auto">
                برای دقت بیشتر، گوشی خود را به صورت افقی (موازی با زمین) نگه دارید و از وسایل مغناطیسی دور باشید.
              </p>
            </div>

          </div>
        )}
      </main>
    </div>
  );
};

export default QiblaPage;
