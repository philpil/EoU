#pragma once
#include "CoreMinimal.h"
#include "GameFramework/PlayerController.h"
#include "EoUPlayerController.generated.h"
UCLASS()
class ECHOESOFUNITY_API AEoUPlayerController : public APlayerController
{
    GENERATED_BODY()
public:
    virtual void SetupInputComponent() override;
    UFUNCTION(BlueprintCallable, Category="Menu")
    void TogglePauseMenu();
private:
    bool bMenuOpen = false;
};
