
#import "AbcCoreJsUi.h"
#import "AbcKeychain.h"
#import <LocalAuthentication/LocalAuthentication.h>

@implementation AbcCoreJsUi

- (dispatch_queue_t)methodQueue
{
    return dispatch_get_main_queue();
}
RCT_EXPORT_MODULE()

RCT_REMAP_METHOD(supportsTouchId, supportsTouchId:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    BOOL supports = [AbcKeychain bHasSecureEnclave];
    NSNumber *num = [NSNumber numberWithInteger:(NSInteger)supports];
    resolve(num);
}

RCT_REMAP_METHOD(getKeychainInt, getKeychainInt:(NSString *)key
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    NSInteger value = [AbcKeychain getKeychainInt:key error:nil];
    NSNumber *num = [NSNumber numberWithInteger:value];
    resolve(num);
}

RCT_REMAP_METHOD(getKeychainString, getKeychainString:(NSString *)key
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    NSString *value = [AbcKeychain getKeychainString:key error:nil];
    resolve(value);
}

RCT_REMAP_METHOD(setKeychainInt, setKeychainInt:(NSInteger) i
                 key:(NSString *)key
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    [AbcKeychain setKeychainInt:i key:key authenticated:YES];
    resolve(nil);
}

RCT_REMAP_METHOD(setKeychainString, setKeychainString:(NSString *) value
                 key:(NSString *)key
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    // Save the state first, so that a failure leaves no new secret behind:
    if (![AbcKeychain saveBiometryStateForKey:key]) {
        reject(@"keychain_error", @"Cannot save the biometric enrollment state", nil);
        return;
    }
    if (![AbcKeychain setKeychainString:value key:key authenticated:YES]) {
        reject(@"keychain_error", @"Cannot save the biometric login", nil);
        return;
    }
    resolve(nil);
}

RCT_REMAP_METHOD(clearKeychain, clearKeychain:(NSString *)key
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    // The state stays for as long as the secret does:
    if ([AbcKeychain setKeychainData:nil key:key authenticated:YES]) {
        [AbcKeychain clearBiometryStateForKey:key];
    }
    resolve(nil);
}

RCT_REMAP_METHOD(hasValidKeychainString, hasValidKeychainString:(NSString *)key
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    NSError *error = nil;
    BOOL valid = [AbcKeychain hasValidKeychainString:key error:&error];
    if (error) {
        reject(@"keychain_error", error.localizedDescription, error);
        return;
    }
    resolve(@(valid));
}

RCT_REMAP_METHOD(hasUntrackedKeychainString, hasUntrackedKeychainString:(NSString *)key
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    NSError *error = nil;
    BOOL untracked = [AbcKeychain hasUntrackedKeychainString:key error:&error];
    if (error) {
        reject(@"keychain_error", error.localizedDescription, error);
        return;
    }
    resolve(@(untracked));
}

RCT_REMAP_METHOD(authenticateTouchID, authenticateTouchID:(NSString *) promptString
                 fallbackString:(NSString *)fallbackString
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    [AbcKeychain authenticateTouchID:promptString
                      fallbackString:fallbackString
                            complete:^(BOOL didAuthenticate) {
                                NSNumber *num = [NSNumber numberWithInteger:(NSInteger)didAuthenticate];
                                resolve(num);
                            }];
}

RCT_REMAP_METHOD(getSupportedBiometryType, getSupportedBiometryType:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    NSString *value = [AbcKeychain getSupportedBiometryType];
    resolve(value);
}

RCT_REMAP_METHOD(backgroundAppRefreshStatus, backgroundAppRefreshStatus:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
    if ([[UIApplication sharedApplication] backgroundRefreshStatus] == UIBackgroundRefreshStatusAvailable) {
      resolve(@"granted"); // Background updates are available for the app.
    }else if([[UIApplication sharedApplication] backgroundRefreshStatus] == UIBackgroundRefreshStatusDenied)
    {
      resolve(@"blocked"); // The user explicitly disabled background behavior for this app.
    }else if([[UIApplication sharedApplication] backgroundRefreshStatus] == UIBackgroundRefreshStatusRestricted)
    {
      resolve(@"unavailable"); // Background updates are unavailable and the user cannot enable them again. For example, this status can occur when parental controls are in effect for the current user.
    }
}
@end
