#include "EoUGameMode.h"
#include "EoUCharacter.h"
#include "EoUPlayerController.h"
#include "RegionZero.h"
#include "Engine/World.h"
#include "EngineUtils.h"
AEoUGameMode::AEoUGameMode()
{
    DefaultPawnClass = AEoUCharacter::StaticClass();
    PlayerControllerClass = AEoUPlayerController::StaticClass();
}
void AEoUGameMode::StartPlay()
{
    // Spawn the prototype environment only if the level has no authored RegionZero actor.
    if (GetWorld() && !TActorIterator<ARegionZero>(GetWorld()))
    {
        GetWorld()->SpawnActor<ARegionZero>(ARegionZero::StaticClass(), FVector::ZeroVector, FRotator::ZeroRotator);
    }
    Super::StartPlay();
}
