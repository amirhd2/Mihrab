import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Compass, MapPin, AlertCircle, RefreshCw } from 'lucide-react';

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
        if (err.code === 1) setError('دسترسی به موقعیت مکانی داده نشد. لطفا دسترسی را فعال کنید.');
        else setError('خطا در دریافت موقعیت مکانی.');
      },
      { enableHighAccuracy: true }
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
      // Non-iOS devices
      setPermissionGranted(true);
      // Try absolute orientation first (better for Android)
      if ('ondeviceorientationabsolute' in window) {
        window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
      } else {
        window.addEventListener('deviceorientation', handleOrientation, true);
      }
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
            <div className="mb-10 text-center h-8">
              {qiblaBearing === null ? (
                <p className="text-secondary-theme animate-pulse">در حال یافتن موقعیت مکانی...</p>
              ) : heading === null ? (
                <p className="text-secondary-theme animate-pulse">در حال کالیبره کردن قطب‌نما...</p>
              ) : isFacingQibla ? (
                <p className="text-emerald-600 dark:text-emerald-400 font-bold text-lg">شما رو به قبله هستید</p>
              ) : (
                <p className="text-secondary-theme font-medium text-lg">گوشی را بچرخانید</p>
              )}
            </div>

            {/* Compass Container */}
            <div className="relative w-64 h-64 sm:w-80 sm:h-80 flex items-center justify-center">
              
              {/* Outer Compass Dial */}
              <div 
                className="absolute inset-0 rounded-full border-4 border-theme/10 bg-surface-card shadow-inner transition-transform duration-300 ease-out flex items-center justify-center"
                style={{ transform: `rotate(${compassRotation}deg)` }}
              >
                {/* North Indicator */}
                <div className="absolute top-2 text-red-500 font-bold text-lg font-mono">N</div>
                <div className="absolute bottom-2 text-secondary-theme font-bold text-lg font-mono">S</div>
                <div className="absolute right-2 text-secondary-theme font-bold text-lg font-mono">E</div>
                <div className="absolute left-2 text-secondary-theme font-bold text-lg font-mono">W</div>
                
                {/* Degree markings (optional subtle lines) */}
                {[...Array(12)].map((_, i) => (
                  <div 
                    key={i} 
                    className="absolute w-0.5 h-full py-1"
                    style={{ transform: `rotate(${i * 30}deg)` }}
                  >
                    <div className={`w-full h-2 rounded-full ${i === 0 ? 'bg-red-500' : 'bg-theme/20'}`} />
                  </div>
                ))}
              </div>

              {/* Kaaba Direction Pointer */}
              {qiblaBearing !== null && (
                <div 
                  className="absolute inset-4 transition-transform duration-300 ease-out z-10 flex flex-col items-center"
                  style={{ transform: `rotate(${pointerRotation}deg)` }}
                >
                  {/* The Arrow */}
                  <div className={`w-0 h-0 border-l-[15px] border-r-[15px] border-b-[30px] border-l-transparent border-r-transparent transition-colors duration-300 ${isFacingQibla ? 'border-b-emerald-500' : 'border-b-amber-500'}`} />
                  {/* The line */}
                  <div className={`w-1.5 h-3/4 rounded-full -mt-1 transition-colors duration-300 ${isFacingQibla ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  
                  {/* Small Kaaba Icon at the top of the pointer */}
                  <div className="absolute top-10 flex items-center justify-center w-12 h-12 bg-black rounded-sm border-2 border-yellow-500 shadow-lg">
                     <div className="w-full h-2 bg-yellow-500 absolute top-2" />
                  </div>
                </div>
              )}
              
              {/* Center Dot */}
              <div className="absolute w-4 h-4 rounded-full bg-primary-theme z-20 shadow-md" />

            </div>

            {/* Debug info (optional, can be hidden) */}
            <div className="mt-12 flex items-center justify-center gap-8 text-sm font-mono text-secondary-theme/70 bg-surface-card px-4 py-2 rounded-2xl border border-theme/10">
              <div className="text-center">
                <div className="text-xs">قبله</div>
                <div>{qiblaBearing !== null ? `${Math.round(qiblaBearing)}°` : '---'}</div>
              </div>
              <div className="text-center">
                <div className="text-xs">گوشی</div>
                <div>{heading !== null ? `${Math.round(heading)}°` : '---'}</div>
              </div>
            </div>

            <div className="mt-8 text-center px-4">
              <p className="text-xs text-secondary-theme opacity-80">
                توجه: برای دقت بیشتر، گوشی خود را از وسایل مغناطیسی دور نگه دارید و آن را روی یک سطح صاف قرار دهید.
              </p>
            </div>

          </div>
        )}
      </main>
    </div>
  );
};

export default QiblaPage;
