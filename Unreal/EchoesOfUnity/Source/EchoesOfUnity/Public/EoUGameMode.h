#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "EoUGameMode.generated.h"
UCLASS()
class ECHOESOFUNITY_API AEoUGameMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AEoUGameMode();
    virtual void StartPlay() override;
};
